"""Exercise real ASGI + Gemini HTTP framing with an offline transport."""
import asyncio
import json
import os
import threading
import unittest
from unittest.mock import Mock, patch

import httpx

from api.app import ReviewService
from api.gemini import GeminiProvider
from api.models import ServiceConfig
from api.server import make_server

ORIGIN = "http://127.0.0.1:5173"


def request_payload():
    return {
        "project_id": "private-project", "request_id": "internal-1", "draft_revision": 2,
        "mask_revision": 3, "source_revision": 1,
        "declarations": dict.fromkeys(("age_eligible", "professional_use", "region_supported",
                                      "consent_granted", "funding_approved"), True),
        "clauses": [{"clause_id": "c1", "text": "📦 Need stock photos by Friday. [redacted]"}],
    }


class ServerTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.calls = []
        self.mode = 200
        self.env = {"GEMINI_API_KEY": "stub-for-local-test", "BRIEFREADY_AI_ENABLED": "1",
                    "BRIEFREADY_ALLOWED_ORIGINS": ORIGIN}

    def respond(self, request):
        self.calls.append(request)
        if callable(self.mode):
            return self.mode(request)
        if self.mode == "timeout":
            raise httpx.ReadTimeout("provider body must not reach client")
        if self.mode == "invalid":
            return httpx.Response(200, json={"status": "completed", "steps": [{"type": "model_output"}]})
        good = dict(tool_name="check_ownership", field="imageSupply", clause_id="c1",
                    quote="stock photos", note="Who will supply the images?")
        rows = [good, {**good, "quote": "invented"}, {**good, "quote": "[redacted]"}]
        return httpx.Response(self.mode, json={"status": "completed", "steps": [
            {"type": "model_output", "content": [{"type": "text", "text": json.dumps({"suggestions": rows})}]}]})

    def client(self, **overrides):
        with patch.dict(os.environ, {**self.env, **overrides}, clear=True):
            app = make_server(httpx.MockTransport(self.respond))
        return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test",
                                 headers={"origin": ORIGIN})

    async def test_unconfigured_is_local_only(self):
        for values in ({"BRIEFREADY_AI_ENABLED": "0"}, {"GEMINI_API_KEY": ""}):
            async with self.client(**values) as client:
                self.assertFalse((await client.get("/healthz")).json()["ai_enabled"])
                self.assertEqual((await client.post("/review", json=request_payload())).status_code, 503)
        self.assertEqual(self.calls, [])

    async def test_bad_array_disables_review_even_with_single_key(self):
        for raw in ("bad-json", "", "[]", '[""]', '["a", null]', '{"key":"not-a-list"}',
                    '["unsafe\\nheader"]', '["a b"]', json.dumps(["k"] * 7)):
            async with self.client(GEMINI_API_KEYS=raw) as client:
                self.assertFalse((await client.get("/healthz")).json()["ai_enabled"])
                self.assertEqual((await client.post("/review", json=request_payload())).status_code, 503)
        self.assertFalse(self.calls)

    @staticmethod
    def credential_error(reason="API_KEY_INVALID", status=400):
        return httpx.Response(status, json={"error":{"message":"never echo secret",
            "details":[{"@type":"type.googleapis.com/google.rpc.ErrorInfo","reason":reason}]}})

    async def test_credential_replacement_sticks_and_never_exposes_keys(self):
        keys = ["expired-placeholder", "usable-placeholder"]
        def reject_first(request):
            self.mode = 200
            return self.credential_error("API_KEY_EXPIRED")
        self.mode = reject_first
        async with self.client(GEMINI_API_KEYS=json.dumps([keys[0], *keys])) as client:
            health = await client.get("/healthz")
            self.assertEqual(health.json(), {"ai_enabled":True, "status":"ok", "store":False})
            for _ in range(2):
                result = await client.post("/review", json=request_payload())
                self.assertEqual(result.status_code, 200)
                for key in keys:
                    self.assertNotIn(key, result.text + str(result.headers))
        self.assertEqual([req.headers["x-goog-api-key"] for req in self.calls], [*keys,keys[1]])
        for req in self.calls:
            for key in keys:
                self.assertNotIn(key, str(req.url) + str(req.content))

    async def test_exhausted_rejected_keys_stop_until_restart(self):
        self.mode = lambda _: self.credential_error()
        async with self.client(GEMINI_API_KEYS=json.dumps([f"test-{i}" for i in range(6)])) as client:
            for _ in range(2):
                result = await client.post("/review", json=request_payload())
                self.assertEqual(result.status_code, 502)
                self.assertNotIn("never echo", result.text)
        self.assertEqual(len(self.calls), 6)

    async def test_quota_pauses_all_keys_and_resumes_same_credential(self):
        for header, body, seconds in (
            ({"Retry-After":"45"}, {}, 45),
            ({}, {"error":{"details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo",
                                       "retryDelay":"2.5s"}]}}, 2.5),
            ({}, {}, 60),
        ):
            self.calls.clear()
            self.mode = lambda _: httpx.Response(429, headers=header, json=body)
            with patch("api.gemini.time") as clock:
                clock.monotonic.return_value = 100
                async with self.client(GEMINI_API_KEYS='["primary","backup"]') as client:
                    for now in (100, 100 + seconds - .01):
                        clock.monotonic.return_value = now
                        result = await client.post("/review", json=request_payload())
                        self.assertEqual(result.status_code, 429)
                        self.assertEqual(result.json()["error"], "provider_rate_limited")
                    self.assertEqual(len(self.calls), 1)
                    clock.monotonic.return_value = 100 + seconds
                    self.mode = 200
                    self.assertEqual((await client.post("/review", json=request_payload())).status_code, 200)
            self.assertEqual([r.headers["x-goog-api-key"] for r in self.calls], ["primary","primary"])

    async def test_non_retryable_failures_do_not_replay(self):
        for mode in (400, 401, 403, 408, 500, 502, 504, "timeout", "invalid",
                     lambda _: self.credential_error("PERMISSION_DENIED"),
                     lambda _: self.credential_error(status=403)):
            self.calls.clear()
            self.mode = mode
            async with self.client(GEMINI_API_KEYS='["primary","backup"]') as client:
                result = await client.post("/review", json=request_payload())
                self.assertIn(result.status_code, (502,504))
            self.assertEqual(len(self.calls), 1)

    async def test_503_then_recovery_preserves_permission_evidence_and_key(self):
        def unavailable_once(_):
            self.mode = 200
            return httpx.Response(503, json={"error": {"message": "private provider detail"}})

        self.mode = unavailable_once
        with self.assertLogs("briefready.api", level="INFO") as logs:
            async with self.client(GEMINI_API_KEYS='["first-placeholder","spare-placeholder"]') as client:
                result = await client.post("/review", json=request_payload())
        self.assertEqual(result.status_code, 200)
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(self.calls[0].content, self.calls[1].content)
        self.assertEqual([r.headers["x-goog-api-key"] for r in self.calls], ["first-placeholder"] * 2)
        self.assertLess(self.calls[1].extensions["timeout"]["read"], self.calls[0].extensions["timeout"]["read"])
        self.assertEqual(result.json()["rejected_count"], 2)
        self.assertTrue(result.json()["requires_human_review"])
        self.assertFalse(result.json()["store"])
        self.assertEqual(result.json()["draft_revision"], request_payload()["draft_revision"])
        events = " ".join(logs.output)
        self.assertIn("provider_retry_scheduled", events)
        self.assertIn("retry_number=1", events)
        self.assertIn("status_code=503", events)
        for private in ("private provider detail", "internal-1", "first-placeholder", "stock photos"):
            self.assertNotIn(private, events)

    async def test_persistent_outage_stops_at_three_attempts_and_returns_safe_503(self):
        self.mode = lambda _: httpx.Response(503, text="sensitive upstream details")
        with patch("api.app._BACKOFF_SECONDS", (0, 0)), patch("api.app.random.uniform", return_value=0):
            async with self.client(GEMINI_API_KEYS='["first-placeholder","spare-placeholder"]') as client:
                result = await client.post("/review", json=request_payload())
        self.assertEqual([r.headers["x-goog-api-key"] for r in self.calls], ["first-placeholder"] * 3)
        self.assertEqual(result.status_code, 503)
        self.assertEqual(result.json()["error"], "provider_unavailable")
        self.assertEqual(result.headers["cache-control"], "no-store")
        self.assertEqual(result.headers["access-control-allow-origin"], ORIGIN)
        for private in ("sensitive upstream details", "internal-1", "first-placeholder", "stock photos"):
            self.assertNotIn(private, result.text)

    async def test_long_retry_hint_never_sleeps_past_budget(self):
        for headers, details in (
            ({"Retry-After":"25"}, []),
            ({"Retry-After":"1"}, [{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"30s"}]),
        ):
            self.mode = lambda _: httpx.Response(503, headers=headers, json={"error":{"details":details}})
            self.calls.clear()
            async with self.client() as client:
                result = await client.post("/review", json=request_payload())
            self.assertEqual(result.status_code, 503)
            self.assertEqual(len(self.calls), 1)

    def test_backoff_honours_hints_and_one_total_deadline(self):
        # Advance a virtual clock rather than sleeping through backoff.
        with patch("api.app.time") as clock, patch("api.app.random.uniform", return_value=0.125):
            clock.monotonic.return_value = 10.0
            def advance(seconds):
                clock.monotonic.return_value += seconds
                return False

            def overload(_):
                advance(.75)
                if len(self.calls) == 2:
                    self.mode = 200
                    return httpx.Response(503, headers={"Retry-After":"3"})
                return httpx.Response(503, json={"error": {"status": "UNAVAILABLE"}})

            self.mode = overload
            stop = Mock(spec=threading.Event)
            stop.is_set.return_value = False
            stop.wait.side_effect = advance
            service = ReviewService(ServiceConfig(ai_enabled=True, rate_limit_per_ip=1),
                                    GeminiProvider("stub", "gemini-test", httpx.MockTransport(self.respond)))
            body, status = service.handle_review(request_payload(), cancelled=stop)
            self.assertEqual((status, body["status"]), (200, "ok"))
            self.assertEqual([args.args[0] for args in stop.wait.call_args_list], [1.125, 3.125])
            self.assertEqual(len(self.calls), 3)
            self.assertEqual(service.handle_review(request_payload())[1], 429)
            self.assertEqual(len(self.calls), 3)

    async def test_quota_after_503_does_not_retry_or_switch_key(self):
        def unavailable_once(_):
            self.mode = 429
            return httpx.Response(503)
        self.mode = unavailable_once
        with patch("api.app._BACKOFF_SECONDS", (0, 0)), patch("api.app.random.uniform", return_value=0):
            async with self.client(GEMINI_API_KEYS='["primary","secondary"]') as client:
                for _ in range(2):
                    self.assertEqual((await client.post("/review", json=request_payload())).status_code, 429)
        self.assertEqual([r.headers["x-goog-api-key"] for r in self.calls], ["primary", "primary"])

    async def test_disconnect_during_wait_cancels_pending_retry(self):
        # Deliver the ASGI disconnect after the first provider call, before its retry.
        loop = asyncio.get_running_loop()
        first_call = asyncio.Event()
        def overload(_):
            loop.call_soon_threadsafe(first_call.set)
            return httpx.Response(503)
        self.mode = overload
        with patch.dict(os.environ, self.env, clear=True):
            app = make_server(httpx.MockTransport(self.respond))
        body = json.dumps(request_payload()).encode()
        scope = {"type":"http", "method":"POST", "scheme":"http", "path":"/review",
                 "query_string":b"", "headers":[(b"origin", ORIGIN.encode()),(b"content-type",b"application/json")]}
        delivered = False
        async def receive():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type":"http.request", "body":body, "more_body":False}
            await first_call.wait()
            return {"type":"http.disconnect"}
        async def send(message):
            pass
        await asyncio.wait_for(app(scope,receive,send), timeout=2)
        self.assertTrue(first_call.is_set())
        self.assertEqual(len(self.calls), 1)

    async def test_new_key_format_blocked_in_passage_and_suggestion(self):
        secret = "AQ." + ("X" * 50)
        payload = request_payload()
        payload["clauses"][0]["text"] += " " + secret
        async with self.client() as client:
            result = await client.post("/review",json=payload)
            self.assertEqual(result.status_code, 400)
            self.assertFalse(self.calls)
            bad = dict(tool_name="check_ownership", field="imageSupply", clause_id="c1",
                       quote="stock photos", note="See " + secret)
            self.mode = lambda _: httpx.Response(200,json={"status":"completed","outputs":[
                {"type":"text","text":json.dumps({"suggestions":[bad]})}]})
            result = await client.post("/review", json=request_payload())
            self.assertEqual(result.json()["rejected_count"], 1)
            self.assertNotIn(secret, result.text)

    async def test_cors_and_privacy(self):
        async with self.client() as client:
            preflight = await client.options("/review", headers={"access-control-request-method":"POST",
                                                                "access-control-request-headers":"content-type"})
            self.assertEqual(preflight.headers["access-control-allow-origin"], ORIGIN)
            bad = await client.post("/review", json=request_payload(), headers={"origin":"https://wrong.example"})
            self.assertEqual(bad.status_code, 403)
            self.assertNotIn("access-control-allow-origin", bad.headers)
            payload = request_payload()
            payload["declarations"]["consent_granted"] = False
            self.assertEqual((await client.post("/review", json=payload)).status_code, 403)
            for sensitive in ("a@example.test", "+91 90123 45678", "https://example.test/file", "password: example"):
                payload = request_payload()
                payload["clauses"][0]["text"] = sensitive
                self.assertEqual((await client.post("/review", json=payload)).status_code, 400)
        self.assertEqual(self.calls, [])

    async def test_gemini_contract_validation_and_offsets(self):
        async with self.client() as client:
            self.assertTrue((await client.get("/healthz")).json()["ai_enabled"])
            response = await client.post("/review", json=request_payload())
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(len(self.calls), 1)
        call = self.calls[0]
        self.assertEqual(call.url.host, "generativelanguage.googleapis.com")
        self.assertNotIn("stub-for-local-test", str(call.url))
        self.assertEqual(call.headers["x-goog-api-key"], "stub-for-local-test")
        body = json.loads(call.content)
        self.assertIs(body["store"], False)
        self.assertEqual(json.loads(body["input"]), request_payload()["clauses"])
        self.assertNotIn("private-project", str(body))
        self.assertNotIn("internal-1", str(body))
        data = response.json()
        self.assertEqual(data["rejected_count"], 2)
        self.assertEqual(len(data["suggestions"]), 1)
        self.assertEqual(data["suggestions"][0]["start"], 8)
        self.assertIs(data["requires_human_review"], True)

    async def test_failures_never_echo_request(self):
        for self.mode, expected in ((429,429), ("timeout",504), ("invalid",502), (401,502)):
            async with self.client() as client:
                result = await client.post("/review", json=request_payload())
            self.assertEqual(result.status_code, expected)
            for private in ("stock photos", "stub-for-local-test", "provider body", "internal-1"):
                self.assertNotIn(private, result.text)
