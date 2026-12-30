"""Gemini transport. Provider output is untrusted until checked by ReviewService."""
import json
import re
import threading
import time
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from .models import ProviderOutcome
from .brief import brief_fields

_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"


def _format(payload: dict) -> dict:
    fields = brief_fields() if payload.get("mode") == "brief" else {
        "tool_name": {"type": "string", "enum": [item["name"] for item in payload["allowed_tools"]]},
        "field": {"type": "string", "enum": payload["allowed_fields"]},
        "clause_id": {"type": "string"},
        "quote": {"type": "string"},
        "note": {"type": "string"},
    }
    row = {"type": "object", "properties": fields, "required": list(fields)}
    return {
        "type": "text",
        "mime_type": "application/json",
        "schema": {
            "type": "object",
            "properties": {"suggestions": {"type": "array", "items": row}},
            "required": ["suggestions"],
        },
    }


def _read_result(body: dict) -> ProviderOutcome:
    if body.get("status") != "completed":
        return ProviderOutcome("refused", False)
    outputs = body.get("outputs", [])
    if "steps" in body:
        outputs = [part for step in body["steps"] if step.get("type") == "model_output"
                   for part in step["content"]]
    chunks = [part["text"] for part in outputs if part.get("type") == "text"]
    if not chunks:
        return ProviderOutcome("refused", False)
    result = json.loads("".join(chunks))
    if type(result) is not dict or set(result) != {"suggestions"} or type(result["suggestions"]) is not list:
        return ProviderOutcome("server_error", False)
    return ProviderOutcome("ok", False, tuple(result["suggestions"]))


def _bounded_json(response: httpx.Response, limit: int) -> dict:
    data = bytearray()
    for chunk in response.iter_bytes():
        if len(data) + len(chunk) > limit:
            raise ValueError("Provider response too large")
        data.extend(chunk)
    return json.loads(data)


def _details(response: httpx.Response) -> list[dict]:
    try:
        details = _bounded_json(response, 16384).get("error", {}).get("details", [])
        return [item for item in details if isinstance(item, dict)] if isinstance(details, list) else []
    except (ValueError, AttributeError, TypeError, RecursionError, httpx.HTTPError):
        return []


def _retry_delay(response: httpx.Response, *, default: float) -> float:
    header = response.headers.get("retry-after", "").strip()
    delay = 0.0
    if re.fullmatch(r"[0-9]{1,10}", header):
        delay = float(header)
    elif header:
        try:
            delay = parsedate_to_datetime(header).timestamp() - time.time()
        except (ValueError, OverflowError, OSError, TypeError):
            pass
    for item in _details(response):
        if item.get("@type") == "type.googleapis.com/google.rpc.RetryInfo":
            duration = str(item.get("retryDelay", ""))
            if re.fullmatch(r"[0-9]{1,10}(?:\.[0-9]{1,9})?s", duration):
                delay = max(delay, float(duration[:-1]))
    return max(delay, 1.0) if delay > 0 else default


class GeminiProvider:
    def __init__(self, key: str | tuple[str, ...], model: str, transport: httpx.BaseTransport | None = None):
        keys = (key,) if isinstance(key, str) else key
        if not keys or any(not k.strip() for k in keys) or not re.fullmatch(r"gemini-[a-z0-9.-]{1,80}", model):
            raise ValueError("Invalid Gemini configuration")
        self._keys = keys
        self._active = 0
        self._blocked_until = 0.0
        self._lock = threading.Lock()
        self._model = model
        self._transport = transport

    def run_review(self, payload: dict[str, Any], timeout_seconds: float) -> ProviderOutcome:
        if payload.get("store") is not False:
            return ProviderOutcome("refused", False)
        body = {
            "model": self._model,
            "store": False,
            "input": json.dumps(payload["clauses"], ensure_ascii=False),
            "system_instruction": payload["system_instruction"] if payload.get("mode") == "brief" else (
                payload["system_instruction"]
                + " Checks: " + json.dumps(payload["allowed_tools"])
                + " Return zero to five useful findings across the supplied project. "
                "Identify conditions, exclusions, responsibilities and gaps without guessing. "
                "Use a short plain-text note. Return an empty array if there is no issue."
            ),
            "response_format": _format(payload),
        }
        try:
            deadline = time.monotonic() + timeout_seconds
            with httpx.Client(transport=self._transport, follow_redirects=False, trust_env=False) as client:
                while True:
                    with self._lock:
                        index = self._active
                        if time.monotonic() < self._blocked_until:
                            return ProviderOutcome("rate_limited", False)
                        if index >= len(self._keys):
                            return ProviderOutcome("server_error", False)
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        return ProviderOutcome("timeout", False)
                    with client.stream("POST", _ENDPOINT, json=body, timeout=remaining, headers={
                        "x-goog-api-key": self._keys[index], "Api-Revision": "2026-05-20",
                    }) as response:
                        if response.status_code == 429:
                            # Project quota covers every key. Never replay a rate-limited request.
                            until = time.monotonic() + _retry_delay(response, default=60.0)
                            with self._lock:
                                self._blocked_until = max(self._blocked_until, until)
                            return ProviderOutcome("rate_limited", False)
                        if response.status_code == 503:
                            # Only an explicit service-unavailable reply can trigger backoff.
                            # Discard all provider prose and retain only the requested delay.
                            return ProviderOutcome("unavailable", False,
                                                   retry_after_seconds=_retry_delay(response, default=0.0))
                        if response.status_code in (400, 401) and any(
                            detail.get("@type") == "type.googleapis.com/google.rpc.ErrorInfo"
                            and detail.get("reason") in ("API_KEY_INVALID", "API_KEY_EXPIRED")
                            for detail in _details(response)
                        ):
                            # A concurrent rejection of the same key must not skip a good backup.
                            with self._lock:
                                self._active = max(self._active, index + 1)
                            continue
                        if response.status_code in (408, 504):
                            return ProviderOutcome("timeout", False)
                        if response.status_code != 200:
                            return ProviderOutcome("server_error", False)
                        return _read_result(_bounded_json(response, 262144))
        except httpx.TimeoutException:
            return ProviderOutcome("timeout", False)
        except (httpx.HTTPError, AttributeError, ValueError, KeyError, TypeError, RecursionError):
            return ProviderOutcome("server_error", False)
