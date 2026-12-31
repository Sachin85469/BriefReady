"""No network or real client content. Test the relay via ASGI against a private temp file."""
import asyncio
import base64
import hashlib
import json
import os
import secrets
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx

from api.server import make_server
from api.exchange import clean_local_store


class ExchangeTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = str(Path(self.temp.name) / "test.db")
        self.headers = {"origin": "http://127.0.0.1:5173"}
        self.owner = secrets.token_urlsafe(32)
        self.identifier = base64.urlsafe_b64encode(hashlib.sha256(self.owner.encode()).digest()).decode().rstrip("=")
        self.data = secrets.token_urlsafe(120)
        self.create = dict(action="create", id=self.identifier, owner=self.owner, days=1, payload=self.data)
        self.view = dict(action="read", id=self.identifier)
        self.check = dict(action="collect", id=self.identifier, owner=self.owner)
        self.close = dict(action="revoke", id=self.identifier, owner=self.owner)

    def client(self, **updates):
        env={"BRIEFREADY_SHARE_STORE": self.path, "BRIEFREADY_ALLOWED_ORIGINS": self.headers["origin"], **updates}
        with patch.dict(os.environ, env, clear=True):
            service = make_server()
        return httpx.AsyncClient(transport=httpx.ASGITransport(app=service),
                                 base_url="http://test", headers=self.headers)

    async def test_opt_in_and_origin(self):
        for settings in [{"VERCEL": "1"}, {"BRIEFREADY_SHARE_STORE": ""}, {"BRIEFREADY_SHARE_STORE": "bad.db"}]:
            async with self.client(**settings) as c:
                self.assertEqual((await c.post("/exchange", json=self.create)).status_code, 404)
        async with self.client() as c:
            self.assertEqual((await c.post("/exchange", json=self.create, headers={"Origin":"https://invalid.test"})).status_code, 403)
            self.assertFalse(Path(self.path).exists())

    async def test_ambiguous_or_non_utf8_requests_are_rejected_before_storage(self):
        raw = json.dumps(self.create)
        async with self.client() as c:
            for data in [b'{"days":7,' + raw[1:].encode(), raw.encode("utf-16")]:
                result = await c.post("/exchange", content=data, headers={"content-type":"application/json"})
                self.assertEqual(result.status_code, 400)
                self.assertNotIn(self.owner, result.text)
                self.assertFalse(Path(self.path).exists())

    async def test_ambiguous_store_response_never_confirms_creation(self):
        settings = dict(VERCEL="1", BRIEFREADY_SHARE_STORE="", BRIEFREADY_SHARE_REDIS_URL="https://store.invalid",
                        BRIEFREADY_SHARE_REDIS_TOKEN=secrets.token_urlsafe(20))
        async with self.client(**settings) as c:
            def ambiguous(_):
                return httpx.Response(200, content=b'{"result":[409],"result":[200,1800000000]}')
            store = httpx.AsyncClient(transport=httpx.MockTransport(ambiguous))
            with patch("api.exchange.httpx.AsyncClient", return_value=store):
                result = await c.post("/exchange", json=self.create)
            self.assertEqual(result.status_code, 503)
            self.assertNotIn(self.owner, result.text)
            self.assertFalse(Path(self.path).exists())

    async def test_validate_and_bound(self):
        async with self.client() as c:
            for edits in [{"owner":"bad"}, {"days":9}, {"days":True}, {"id":[]}, {"payload":"not encrypted!"},
                          {"privateNotes":"never send"}, {"action":"view"}, {"action":[]}, {"days":{}}]:
                self.assertEqual((await c.post("/exchange", json={**self.create, **edits})).status_code, 400)
            self.assertEqual((await c.post("/exchange?x=123", json=self.create)).status_code, 400)
            self.assertEqual((await c.post("/exchange", json={**self.create, "payload":"a"*155000})).status_code, 413)
            self.assertFalse(Path(self.path).exists())

    async def test_recipient_cannot_collect_replies_or_revoke(self):
        async with self.client() as c:
            r = await c.post("/exchange", json=self.create)
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.headers["cache-control"], "no-store")
            self.assertNotIn(self.owner.encode(),Path(self.path).read_bytes())
            self.assertNotIn(self.identifier.encode(),Path(self.path).read_bytes())
            self.assertEqual((await c.post("/exchange", json=self.create)).status_code, 409)
            self.assertEqual((await c.post("/exchange", json=self.view)).json()["payload"], self.data)
            self.assertEqual((await c.post("/exchange", json=self.check)).json()["payload"], "")
            answers=[secrets.token_urlsafe(70) for _ in range(2)]
            responses=await asyncio.gather(*(c.post("/exchange", json={"action":"reply","id":self.identifier,
                                                                      "payload":a}) for a in answers))
            self.assertEqual(sorted(r.status_code for r in responses),[200,409])
            visible=await c.post("/exchange", json=self.view)
            self.assertTrue(visible.json()["answered"])
            self.assertNotIn(self.owner, visible.text)
            for a in answers:
                self.assertNotIn(a,visible.text)
            for req in (self.check,self.close):
                self.assertEqual((await c.post("/exchange", json={**req,"owner":self.identifier})).status_code, 404)
        async with self.client() as c:
            self.assertIn((await c.post("/exchange",json=self.check)).json()["payload"], answers)
            self.assertEqual((await c.post("/exchange",json=self.close)).status_code, 200)
            self.assertEqual((await c.post("/exchange", json={**self.create,"owner":self.identifier})).status_code,400)
            for req in [self.view,self.check,self.close,{"action":"reply","id":self.identifier,"payload":self.data}]:
                self.assertEqual((await c.post("/exchange",json=req)).status_code,404)

    async def test_expiry(self):
        async with self.client() as c:
            with patch("api.exchange.time.time", return_value=1500000000):
                result=(await c.post("/exchange",json={**self.create,"days":7})).json()
                self.assertEqual(result["expires"],1500000000+7*86400)
            with patch("api.exchange.time.time", return_value=result["expires"]):
                self.assertEqual((await c.post("/exchange",json=self.view)).status_code,404)

    async def test_idle_cleanup_and_no_public_cleanup(self):
        import sqlite3
        async with self.client() as c:
            self.assertEqual((await c.post("/exchange",json={**self.view,"action":"cleanup"})).status_code,400)
            expires=(await c.post("/exchange",json=self.create)).json()["expires"]
        conn=sqlite3.connect(self.path)
        self.addCleanup(conn.close)
        for now,count in [(expires-1,1),(expires,0)]:
            with patch("api.exchange.time.time",return_value=now):
                clean_local_store(self.path)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM briefready_links").fetchone()[0],count)

    async def test_cold_start_restores_answer_and_revocation(self):
        reply = secrets.token_urlsafe(80)
        async with self.client() as c:
            created = await c.post("/exchange", json=self.create)
            self.assertEqual(created.status_code, 200)
        async with self.client() as c:
            sent = await c.post("/exchange", json={**self.view, "action":"reply", "payload":reply})
            self.assertEqual(sent.json()["expires"], created.json()["expires"])
        async with self.client() as c:
            self.assertEqual((await c.post("/exchange", json=self.check)).json()["payload"], reply)
            self.assertEqual((await c.post("/exchange", json=self.close)).status_code, 200)
        async with self.client() as c:
            self.assertEqual((await c.post("/exchange", json=self.view)).status_code, 404)

    async def test_storage_configuration_errors_do_not_write_locally(self):
        for details in [{"BRIEFREADY_SHARE_REDIS_URL":"https://store.invalid"}, {"BRIEFREADY_SHARE_REDIS_TOKEN":"test"},
                        {"BRIEFREADY_SHARE_STORE":"", "BRIEFREADY_SHARE_REDIS_URL":"http://invalid.test", "BRIEFREADY_SHARE_REDIS_TOKEN":"test"},
                        {"BRIEFREADY_SHARE_REDIS_URL":"https://store.invalid", "BRIEFREADY_SHARE_REDIS_TOKEN":"test"}]:
            async with self.client(**details) as c:
                self.assertEqual((await c.post("/exchange", json=self.create)).status_code,404)
        self.assertFalse(Path(self.path).exists())

    async def test_exchange_ip_budget_across_links(self):
        # Model a Vercel worker with two different visitors behind one proxy.
        settings = dict(VERCEL="1", BRIEFREADY_SHARE_STORE="", BRIEFREADY_SHARE_REDIS_URL="https://store.invalid",
                        BRIEFREADY_SHARE_REDIS_TOKEN=secrets.token_urlsafe(20))
        buckets = set()
        def store_reply(req):
            buckets.add(json.loads(req.content)[4])
            return httpx.Response(200, json={"result":[404]})
        async with self.client(**settings) as c:
            async def read(ip):
                store = httpx.AsyncClient(transport=httpx.MockTransport(store_reply))
                with patch("api.exchange.httpx.AsyncClient", return_value=store):
                    return await c.post("/exchange", json=dict(action="read", id=secrets.token_urlsafe(32)),
                                        headers={"x-vercel-forwarded-for":ip})
            for _ in range(60):
                self.assertEqual((await read("192.0.2.1")).status_code, 404)
            self.assertEqual(len(buckets), 1)
            limited = await read("192.0.2.1")
            self.assertEqual(limited.status_code, 429)
            self.assertEqual(limited.headers["retry-after"], "60")
            self.assertEqual((await read("192.0.2.2")).status_code, 404)
            self.assertEqual(len(buckets), 2)

    async def test_remote_transport_and_provider_errors(self):
        token = secrets.token_urlsafe(20)
        settings = dict(VERCEL="1", BRIEFREADY_SHARE_STORE="", BRIEFREADY_SHARE_REDIS_URL="https://store.invalid",
                        BRIEFREADY_SHARE_REDIS_TOKEN=token)
        async with self.client(**settings) as c:
            for result,expected in [([200,1800000000],200),([404],404),([409],409),([429,17],429),([200],503),
                                    ({"error":"failure"},503),([200,1800000000,token],503)]:
                def handle(req):
                    self.assertEqual(str(req.url),"https://store.invalid")
                    self.assertEqual(req.headers["Authorization"],"Bearer "+token)
                    self.assertNotIn(self.owner.encode(),req.content)
                    cmd=json.loads(req.content)
                    self.assertEqual(cmd[0],"EVAL")
                    self.assertEqual(cmd[2],2)
                    self.assertRegex(cmd[4],r"^rate:exchange:[a-f0-9]{64}$")
                    self.assertEqual(cmd[5],"create")
                    self.assertEqual(cmd[-2:], [self.data,86400])
                    return httpx.Response(200,json={"result":result})
                store=httpx.AsyncClient(transport=httpx.MockTransport(handle))
                with patch("api.exchange.httpx.AsyncClient",return_value=store):
                    r=await c.post("/exchange",json=self.create)
                    self.assertEqual(r.status_code,expected)
                    if expected == 429:
                        self.assertEqual(r.headers["retry-after"],"17")
                        self.assertIn("Retry-After",r.headers["access-control-expose-headers"])
                    self.assertNotIn(token,r.text)
            # Oversized remote response fails closed with 503.
            def handle_large(_req):
                return httpx.Response(200,content=b'{"result":"' + b"a"*170000 + b'"}')
            store=httpx.AsyncClient(transport=httpx.MockTransport(handle_large))
            with patch("api.exchange.httpx.AsyncClient",return_value=store):
                self.assertEqual((await c.post("/exchange",json=self.create)).status_code,503)
        self.assertFalse(Path(self.path).exists())

    async def test_rate_limit_and_duplicate_content_type(self):
        async with self.client() as c:
            raw = json.dumps(self.view).encode()
            dup = await c.post("/exchange", content=raw, headers=[("content-type","application/json"),("content-type","text/plain")])
            self.assertEqual(dup.status_code, 400)
            statuses = [(await c.post("/exchange", json=self.view)).status_code for _ in range(31)]
            self.assertEqual(statuses[-1], 429)
