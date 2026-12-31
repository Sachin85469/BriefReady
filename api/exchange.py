"""Optional encrypted brief relay. No access to AI, project files or transcripts."""
import asyncio
import base64
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.requests import ClientDisconnect

from .app import (
    SAFE_RESPONSE_HEADERS,
    normalize_client_ip,
    read_bounded_body,
    validate_content_length_headers,
    validate_content_type,
)
from .validation import SlidingWindowRateLimiter, parse_strict_json

# Only random capabilities and browser-encrypted envelopes are accepted.
_KEY = re.compile(r"[A-Za-z0-9_-]{43}")
_DATA = re.compile(r"[A-Za-z0-9_-]{39,150000}")
_FIELDS = {
    "create": {"owner", "payload", "days"},
    "read": set(),
    "reply": {"payload"},
    "collect": {"owner"},
    "revoke": {"owner"},
}


def _parse(data):
    if not isinstance(data, dict):
        raise ValueError
    op = data.get("action")
    if not isinstance(op, str) or op not in _FIELDS or set(data) != _FIELDS[op] | {"action", "id"}:
        raise ValueError
    if not _KEY.fullmatch(data["id"]):
        raise ValueError
    if "owner" in data and not _KEY.fullmatch(data["owner"]):
        raise ValueError
    # A reader must not be able to re-create a revoked URL with a new
    # management key. Check ownership on creation and keep denial generic
    # when the reader later asks to collect or revoke.
    if op == "create":
        bound_id = base64.urlsafe_b64encode(hashlib.sha256(data["owner"].encode()).digest()).decode().rstrip("=")
        if not secrets.compare_digest(bound_id, data["id"]):
            raise ValueError
    if "days" in data and (type(data["days"]) is not int or data["days"] not in (1, 7)):
        raise ValueError
    if "payload" in data and not _DATA.fullmatch(data["payload"]):
        raise ValueError
    if op == "reply" and len(data["payload"]) > 30000:
        raise ValueError
    return (op, hashlib.sha256(data["id"].encode()).hexdigest(),
            hashlib.sha256(data.get("owner", "").encode()).hexdigest(),
            data.get("payload", ""), data.get("days", 0) * 86400)


def _local(path, op, key, owner, payload, ttl):
    db = sqlite3.connect(path, timeout=3, isolation_level=None)
    try:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS briefready_links (
          id TEXT PRIMARY KEY, owner TEXT, expires INTEGER, body TEXT, answer TEXT)""")
        db.execute("CREATE INDEX IF NOT EXISTS briefready_expiry ON briefready_links(expires)")
        now = int(time.time())
        db.execute("DELETE FROM briefready_links WHERE expires <= ?", (now,))
        if op == "cleanup":
            db.commit()
            return
        row = db.execute("SELECT owner, expires, body, answer FROM briefready_links WHERE id=?", (key,)).fetchone()
        if op == "create":
            if row or db.execute("SELECT COUNT(*) FROM briefready_links").fetchone()[0] >= 1000:
                result = [409]
            else:
                db.execute("INSERT INTO briefready_links VALUES (?,?,?,?,NULL)", (key, owner, now+ttl, payload))
                result = [200, now+ttl]
        elif not row or (op in ("collect", "revoke") and not secrets.compare_digest(row[0], owner)):
            result = [404]
        elif op == "revoke":
            db.execute("DELETE FROM briefready_links WHERE id=?", (key,))
            result = [200, row[1]]
        elif op == "read":
            result = [200, row[1], row[2], int(bool(row[3]))]
        elif op == "collect":
            result = [200, row[1], row[3] or ""]
        elif row[3]:
            result = [409]
        else:
            db.execute("UPDATE briefready_links SET answer=? WHERE id=?", (payload, key))
            result = [200, row[1]]
        db.commit()
        return result
    finally:
        db.close()


def clean_local_store(path):
    """Startup and idle maintenance. Not an API operation."""
    _local(path, "cleanup", None, None, None, None)


# Atomic writes and TTL for a durable Redis REST deployment. Replies cannot
# extend expiry or race a revocation into recreating a removed record.
_SCRIPT = """
local op,owner,body,ttl=unpack(ARGV)
local k=KEYS[1]
-- Shared across serverless workers. The rate key has a separate lifetime
-- and contains only a keyed digest, never the client's address.
local counter=KEYS[2]
local count=redis.call('INCR',counter)
if count==1 or redis.call('TTL',counter)<0 then redis.call('EXPIRE',counter,60) end
if count>60 then return {429,math.max(1,redis.call('TTL',counter))} end
local index='briefready:links'
local now=tonumber(redis.call('TIME')[1])
if op=='create' then
  redis.call('ZREMRANGEBYSCORE',index,'-inf',now)
  if redis.call('EXISTS',k)==1 or redis.call('ZCARD',index)>=1000 then return {409} end
  local exp=now+tonumber(ttl)
  redis.call('HSET',k,'owner',owner,'body',body,'exp',exp)
  redis.call('EXPIREAT',k,exp)
  redis.call('ZADD',index,exp,k)
  return {200,exp}
end
local row=redis.call('HMGET',k,'owner','exp','body','answer')
if not row[1] or ((op=='collect' or op=='revoke') and row[1]~=owner) then return {404} end
local exp=tonumber(row[2])
if op=='revoke' then redis.call('DEL',k) redis.call('ZREM',index,k) return {200,exp} end
if op=='read' then return {200,exp,row[3],row[4] and 1 or 0} end
if op=='collect' then return {200,exp,row[4] or ''} end
if row[4] then return {409} end
redis.call('HSET',k,'answer',body)
return {200,exp}
"""


def _valid_result(result, op):
    # Do not forward malformed store responses, provider errors or arbitrary fields.
    if not isinstance(result, list) or not result or type(result[0]) is not int:
        return False
    if result[0] in (404, 409):
        return len(result) == 1
    if result[0] != 200 or len(result) != {"read": 4, "collect": 3}.get(op, 2):
        return False
    if type(result[1]) is not int or not 0 < result[1] < 8640000000000:
        return False
    if op == "read":
        return (isinstance(result[2], str) and bool(_DATA.fullmatch(result[2]))
                and type(result[3]) is int and result[3] in (0, 1))
    if op == "collect":
        return result[2] == "" or (isinstance(result[2], str) and len(result[2]) <= 30000
                                    and bool(_DATA.fullmatch(result[2])))
    return True


def mount_exchange(server):
    url = os.getenv("BRIEFREADY_SHARE_REDIS_URL", "")
    token = os.getenv("BRIEFREADY_SHARE_REDIS_TOKEN", "")
    path = os.getenv("BRIEFREADY_SHARE_STORE", "")
    try:
        endpoint = urlsplit(url)
        remote = (token and token.isascii() and token.isprintable() and not any(c.isspace() for c in token)
                  and endpoint.scheme == "https" and endpoint.hostname and endpoint.username is None
                  and endpoint.port in (None, 443) and not endpoint.query and not endpoint.fragment
                  and endpoint.path in ("", "/") and not path)
    except ValueError:
        remote = False
    local = (not os.getenv("VERCEL") and not url and not token and Path(path).is_absolute())
    if not (remote or local):
        return

    limiter = SlidingWindowRateLimiter(per_ip=60, per_project=30, window_seconds=60)

    def response(code, body=None, retry=60):
        return JSONResponse(body or {"error": "unavailable"}, status_code=code,
                            headers={**SAFE_RESPONSE_HEADERS, "Cache-Control": "no-store",
                                     **({"Retry-After": str(retry)} if code == 429 else {})})

    @server.post("/exchange", response_model=None)
    async def exchange(request: Request):
        content_types = request.headers.getlist("content-type")
        if request.url.query or len(content_types) != 1 or not validate_content_type(content_types[0]):
            return response(400)
        declared_length, valid_length = validate_content_length_headers(request.headers.getlist("content-length"))
        if not valid_length:
            return response(400)
        if declared_length is not None and declared_length > 151000:
            return response(413)
        client_ip = normalize_client_ip(request.client.host if request.client is not None else None)
        if not limiter.check_and_record_ip(client_ip):
            return response(429)
        try:
            raw = await read_bounded_body(request.stream(), 151000)
            if raw is None:
                return response(413)
            if declared_length is not None and len(raw) != declared_length:
                return response(400)
            op, key, owner, data, ttl = _parse(parse_strict_json(raw.decode("utf-8")))
        except (ValueError, TypeError, RecursionError, ClientDisconnect):
            return response(400)
        if not limiter.check_and_record_project(key):
            return response(429)
        try:
            if remote:
                digest = hmac.digest(token.encode(), str(client_ip).encode(), "sha256").hex()
                async with httpx.AsyncClient(timeout=6, trust_env=False) as client:
                    async with client.stream(
                        "POST",
                        url,
                        headers={"Authorization": "Bearer " + token},
                        json=["EVAL", _SCRIPT, 2, "briefready:" + key,
                              "rate:exchange:" + digest, op, owner, data, ttl],
                    ) as r:
                        r.raise_for_status()
                        remote_raw = await read_bounded_body(r.aiter_bytes(), 160000)
                        if remote_raw is None:
                            return response(503)
                        result = parse_strict_json(remote_raw.decode("utf-8"))["result"]
            else:
                result = await asyncio.to_thread(_local, path, op, key, owner, data, ttl)
            if (isinstance(result, list) and len(result) == 2 and result[0] == 429
                    and type(result[1]) is int and 0 <= result[1] <= 60):
                return response(429, retry=max(1, result[1]))
            if not _valid_result(result, op):
                return response(503)
            if result[0] in (409, 404):
                return response(result[0])
            if result[0] == 200:
                return response(200, {"expires": result[1], "payload": result[2] if len(result)>2 else "",
                                      "answered": len(result)>3 and result[3] == 1})
        except (sqlite3.Error, OSError, ValueError, KeyError, IndexError, TypeError, RecursionError, httpx.HTTPError):
            pass
        return response(503)
