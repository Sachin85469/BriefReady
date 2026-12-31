"""ASGI entrypoint for local development and Vercel."""
import json
from ipaddress import ip_address
import os
from urllib.parse import urlsplit

from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .app import SAFE_RESPONSE_HEADERS, create_app
from .gemini import GeminiProvider
from .exchange import mount_exchange
from .models import ServiceConfig


def _allowed_origins() -> list[str]:
    defaults = "" if os.getenv("VERCEL") else "http://127.0.0.1:5173,http://localhost:5173"
    origins = []
    for value in os.environ.get("BRIEFREADY_ALLOWED_ORIGINS", defaults).split(","):
        origin = value.strip().rstrip("/")
        url = urlsplit(origin)
        if not url.hostname or url.username or "*" in origin or origin != f"{url.scheme}://{url.netloc}":
            continue
        if url.scheme == "https" or (url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1")):
            origins.append(origin)
    return origins


def _credentials() -> tuple[str, ...]:
    """An explicitly supplied array takes precedence. Fail closed on any bad entry."""
    raw = os.getenv("GEMINI_API_KEYS")
    try:
        entries = json.loads(raw) if raw is not None else [os.getenv("GEMINI_API_KEY", "")]
    except (ValueError, RecursionError):
        return ()
    if not isinstance(entries, list) or not 1 <= len(entries) <= 6:
        return ()
    if any(not isinstance(k, str) or not k.isascii() or not k.isprintable()
           or " " in k or not 1 <= len(k) <= 256 for k in entries):
        return ()
    return tuple(dict.fromkeys(entries))


def make_server(transport=None):
    origins = _allowed_origins()
    provider = None
    if origins and os.getenv("BRIEFREADY_AI_ENABLED") == "1" and (keys := _credentials()):
        provider = GeminiProvider(keys, os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"), transport)
    server = create_app(ServiceConfig(ai_enabled=provider is not None), provider)
    mount_exchange(server)
    vercel = os.getenv("VERCEL") == "1"

    @server.middleware("http")
    async def check_origin(request, call_next):
        if request.method == "POST" and request.headers.get("origin") not in origins:
            return JSONResponse({"error": "origin_denied"}, status_code=403, headers=SAFE_RESPONSE_HEADERS)
        # Only the Vercel ingress supplies this trusted address. Never use
        # caller-provided forwarding headers when running standalone.
        if vercel and request.method == "POST":
            forwarded_values = request.headers.getlist("x-vercel-forwarded-for")
            if len(forwarded_values) == 1 and forwarded_values[0].strip():
                try:
                    address = ip_address(forwarded_values[0].strip())
                except ValueError:
                    pass  # Fall back to the socket peer for malformed values.
                else:
                    request.scope["client"] = (str(address), 0)
        response = await call_next(request)
        if response.status_code == 429:
            response.headers.setdefault("Retry-After", "60")
        return response

    server.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
                          expose_headers=["Retry-After"], allow_headers=["Content-Type"], allow_credentials=False)
    return server


app = make_server()
