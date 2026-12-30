"""Framework-free review service core plus lazy-imported FastAPI app factory."""

import asyncio
import ipaddress
import logging
import random
import re
import threading
import time
from collections.abc import AsyncIterable, Sequence
from typing import Any

from .models import (
    HealthzResponse,
    ProviderOutcome,
    ReviewResponse,
    SafeErrorResponse,
    ServiceConfig,
)
from .provider import ReviewProvider
from .brief import validate_brief
from .validation import (
    NoBodyLogFilter,
    SlidingWindowRateLimiter,
    build_model_payload,
    safe_log_event,
    validate_provider_response_with_count,
    validate_review_request,
)

_ASCII_DIGITS_RE = re.compile(r"[0-9]+")
_MAX_CONTENT_LENGTH_DIGITS = 20
_MAX_CONCURRENT_REVIEWS = 8
_BACKOFF_SECONDS = (1.0, 2.0)
_MIN_RETRY_BUDGET_SECONDS = 1.0

SAFE_RESPONSE_HEADERS: dict[str, str] = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
}

_PROVIDER_ERROR_MAP: dict[str, tuple[str, str, int]] = {
    "unavailable": (
        "provider_unavailable",
        "Optional review is temporarily unavailable. Try again later.",
        503,
    ),
    "timeout": (
        "provider_timeout",
        "Optional review provider timed out.",
        504,
    ),
    "rate_limited": (
        "provider_rate_limited",
        "Optional review provider rate limit reached.",
        429,
    ),
    "refused": (
        "provider_refused",
        "Optional review provider refused the request.",
        422,
    ),
    "server_error": (
        "provider_error",
        "Optional review provider returned an error.",
        502,
    ),
}


class ReviewService:
    """Stateless optional review service enforcing off-switch, limits, and validation."""

    def __init__(
        self,
        config: ServiceConfig | None = None,
        provider: ReviewProvider | None = None,
        rate_limiter: SlidingWindowRateLimiter | None = None,
        logger: logging.Logger | None = None,
    ) -> None:
        self.config = config if config is not None else ServiceConfig()
        self.provider = provider
        self.rate_limiter = (
            rate_limiter
            if rate_limiter is not None
            else SlidingWindowRateLimiter(
                per_ip=self.config.rate_limit_per_ip,
                per_project=self.config.rate_limit_per_project,
                window_seconds=self.config.rate_limit_window_seconds,
            )
        )
        self.logger = logger if logger is not None else logging.getLogger("briefready.api")
        if not any(isinstance(existing, NoBodyLogFilter) for existing in self.logger.filters):
            self.logger.addFilter(NoBodyLogFilter())

    def handle_healthz(self) -> tuple[dict[str, Any], int]:
        """Return text-free readiness status without invoking any provider."""
        response = HealthzResponse(
            status="ok",
            ai_enabled=self.config.ai_enabled,
            store=False,
        )
        return response.to_dict(), 200

    def handle_review(
        self,
        raw_body: bytes | str | dict[str, Any],
        client_ip: str = "unknown",
        *,
        cancelled: threading.Event | None = None,
    ) -> tuple[dict[str, Any], int]:
        """Process a POST /review payload safely with zero client-text logging."""
        started = time.monotonic()

        # 1. Operational off switch executes before parsing, rate limiting, or provider calls.
        if not self.config.ai_enabled:
            safe_log_event(
                self.logger,
                logging.INFO,
                "optional_review_disabled",
                status_code=503,
                ai_enabled=False,
                store=False,
            )
            return (
                SafeErrorResponse(
                    error="optional_review_disabled",
                    message="Optional review service is disabled.",
                ).to_dict(),
                503,
            )

        # 2. Require an explicit configured provider before rate limiting or validation.
        if self.provider is None:
            safe_log_event(
                self.logger,
                logging.ERROR,
                "provider_unavailable",
                status_code=503,
                store=False,
            )
            return (
                SafeErrorResponse(
                    error="provider_unavailable",
                    message="Optional review provider is unavailable.",
                ).to_dict(),
                503,
            )

        # 3. Enforce per-IP sliding window limit before heavy parsing.
        normalized_ip = normalize_client_ip(client_ip)
        if not self.rate_limiter.check_and_record_ip(normalized_ip):
            safe_log_event(
                self.logger,
                logging.WARNING,
                "rate_limited_ip",
                status_code=429,
                store=False,
            )
            return (
                SafeErrorResponse(
                    error="rate_limited",
                    message="Too many requests. Please wait before trying again.",
                ).to_dict(),
                429,
            )

        # 4. Validate shape, bounds, allowlists, opaque IDs, and declarations.
        req, err, status = validate_review_request(raw_body, self.config)
        if err is not None or req is None:
            error_code = err.error if err is not None else "invalid_request"
            safe_log_event(
                self.logger,
                logging.WARNING,
                error_code,
                status_code=status,
                store=False,
            )
            payload_err = (
                err
                if err is not None
                else SafeErrorResponse(error="invalid_request", message="Request is invalid.")
            )
            return payload_err.to_dict(), status

        # 5. Enforce per-project sliding window limit only after validation succeeds.
        if not self.rate_limiter.check_and_record_project(req.project_id):
            safe_log_event(
                self.logger,
                logging.WARNING,
                "rate_limited_project",
                status_code=429,
                store=False,
            )
            return (
                SafeErrorResponse(
                    error="rate_limited",
                    message="Too many requests for this project. Please wait before trying again.",
                ).to_dict(),
                429,
            )

        # 6. Build minimized outbound payload with store=False enforced.
        outbound_payload = build_model_payload(req, self.config)
        if outbound_payload.get("store") is not False:
            safe_log_event(
                self.logger,
                logging.ERROR,
                "store_guard_failed",
                status_code=500,
                store=False,
            )
            return (
                SafeErrorResponse(
                    error="internal_error",
                    message="Optional review service configuration error.",
                ).to_dict(),
                500,
            )

        # 7. Retry only a definitive 503, inside the same consent, rate-limit and time budget.
        try:
            outcome = self._review_with_backoff(
                self.provider, outbound_payload, started + self.config.timeout_seconds,
                cancelled if cancelled is not None else threading.Event(),
            )
        except Exception:
            duration_ms = round((time.monotonic() - started) * 1000, 2)
            safe_log_event(
                self.logger,
                logging.ERROR,
                "provider_exception",
                status_code=502,
                duration_ms=duration_ms,
                store=False,
            )
            return (
                SafeErrorResponse(
                    error="provider_error",
                    message="Optional review provider failed.",
                ).to_dict(),
                502,
            )

        if not isinstance(outcome, ProviderOutcome):
            duration_ms = round((time.monotonic() - started) * 1000, 2)
            safe_log_event(
                self.logger,
                logging.ERROR,
                "provider_error",
                status_code=502,
                duration_ms=duration_ms,
                store=False,
            )
            return (
                SafeErrorResponse(
                    error="provider_error",
                    message="Optional review provider returned an invalid outcome.",
                ).to_dict(),
                502,
            )

        # 8. Map non-ok provider outcomes without echoing provider messages.
        if outcome.status != "ok":
            mapped = _PROVIDER_ERROR_MAP.get(
                outcome.status,
                ("provider_error", "Optional review provider returned an error.", 502),
            )
            err_code, err_message, err_status = mapped
            duration_ms = round((time.monotonic() - started) * 1000, 2)
            safe_log_event(
                self.logger,
                logging.WARNING,
                err_code,
                status_code=err_status,
                duration_ms=duration_ms,
                simulated=outcome.simulated,
                store=False,
            )
            return (
                SafeErrorResponse(
                    error=err_code,
                    message=err_message,
                    simulated=outcome.simulated,
                ).to_dict(),
                err_status,
            )

        # 9. Validate every suggestion independently against submitted masked clauses.
        validate_output = validate_brief if req.mode == "brief" else validate_provider_response_with_count
        accepted, rejected, rejected_count = validate_output(
            outcome.suggestions,
            req,
            self.config,
        )

        # 10. Return revision-bound response marked for human review.
        duration_ms = round((time.monotonic() - started) * 1000, 2)
        safe_log_event(
            self.logger,
            logging.INFO,
            "review_completed",
            status_code=200,
            duration_ms=duration_ms,
            clause_count=len(req.clauses),
            accepted_count=len(accepted),
            rejected_count=rejected_count,
            simulated=outcome.simulated,
            store=False,
        )
        response = ReviewResponse(
            status="ok",
            request_id=req.request_id,
            draft_revision=req.draft_revision,
            mask_revision=req.mask_revision,
            source_revision=req.source_revision,
            suggestions=accepted,
            rejected_count=rejected_count,
            rejected_reasons=rejected,
            requires_human_review=True,
            simulated=outcome.simulated,
            store=False,
        )
        return response.to_dict(), 200

    def _review_with_backoff(
        self, provider: ReviewProvider, payload: dict[str, Any], deadline: float, cancelled: threading.Event,
    ) -> ProviderOutcome:
        retries = 0
        while True:
            remaining = deadline - time.monotonic()
            if cancelled.is_set() or remaining <= 0:
                return ProviderOutcome("timeout", False)
            outcome = provider.run_review(payload, remaining)
            if not isinstance(outcome, ProviderOutcome) or outcome.status != "unavailable":
                return outcome
            if retries == len(_BACKOFF_SECONDS) or cancelled.is_set():
                return outcome
            delay = max(_BACKOFF_SECONDS[retries], outcome.retry_after_seconds) + random.uniform(0, 0.25)
            if delay + _MIN_RETRY_BUDGET_SECONDS > deadline - time.monotonic():
                return outcome
            retries += 1
            safe_log_event(self.logger, logging.INFO, "provider_retry_scheduled", status_code=503,
                           retry_number=retries, retry_delay_ms=round(delay * 1000), store=False)
            if cancelled.wait(delay):
                return outcome


_DEFAULT_SERVICE = ReviewService(config=ServiceConfig())


def handle_healthz(service: ReviewService | None = None) -> tuple[dict[str, Any], int]:
    """Convenience wrapper for GET /healthz using default AI-OFF config."""
    active_service = service if service is not None else _DEFAULT_SERVICE
    return active_service.handle_healthz()


def handle_review(
    payload: bytes | str | dict[str, Any],
    client_ip: str = "unknown",
    service: ReviewService | None = None,
) -> tuple[dict[str, Any], int]:
    """Convenience wrapper for POST /review using default AI-OFF config."""
    active_service = service if service is not None else _DEFAULT_SERVICE
    return active_service.handle_review(payload, client_ip=client_ip)


def validate_content_length(header_value: str | None) -> tuple[int | None, bool]:
    """Validate optional Content-Length using bounded strict ASCII digits only."""
    if header_value is None:
        return None, True
    if (
        type(header_value) is not str
        or len(header_value) > _MAX_CONTENT_LENGTH_DIGITS
        or _ASCII_DIGITS_RE.fullmatch(header_value) is None
    ):
        return None, False
    try:
        return int(header_value), True
    except ValueError:
        return None, False


def validate_content_length_headers(values: Sequence[str] | None) -> tuple[int | None, bool]:
    """Validate Content-Length header list, rejecting duplicate header instances."""
    if not values:
        return None, True
    if len(values) > 1:
        return None, False
    return validate_content_length(values[0])


def validate_content_type(header_value: str | None) -> bool:
    """Require exact application/json media type with optional charset=utf-8."""
    if type(header_value) is not str:
        return False
    parts = header_value.split(";")
    if parts[0].strip().lower() != "application/json":
        return False
    if len(parts) == 1:
        return True
    if len(parts) != 2:
        return False
    param = parts[1].strip()
    if "=" not in param:
        return False
    key, value = param.split("=", 1)
    return key.strip().lower() == "charset" and value.strip().lower() == "utf-8"


def normalize_client_ip(raw_ip: str | None) -> str:
    """Normalize peer IP addresses, unwrapping IPv4-mapped IPv6 addresses."""
    if type(raw_ip) is not str:
        return "unknown"
    candidate = raw_ip.strip()
    if not candidate:
        return "unknown"
    try:
        parsed = ipaddress.ip_address(candidate)
    except ValueError:
        return candidate
    if isinstance(parsed, ipaddress.IPv6Address) and parsed.ipv4_mapped is not None:
        return str(parsed.ipv4_mapped)
    return str(parsed)


async def read_bounded_body(stream: AsyncIterable[bytes], max_bytes: int) -> bytes | None:
    """Read an async byte stream up to max_bytes, returning None immediately on overflow."""
    if type(max_bytes) is not int or max_bytes < 0:
        raise ValueError("max_bytes must be a non-negative int.")
    buffer = bytearray()
    async for chunk in stream:
        if not chunk:
            continue
        if len(buffer) + len(chunk) > max_bytes:
            return None
        buffer.extend(chunk)
    return bytes(buffer)


def create_app(
    config: ServiceConfig | None = None,
    provider: ReviewProvider | None = None,
) -> Any:
    """Lazy-imported FastAPI factory mounting GET /healthz and POST /review."""
    try:
        from fastapi import FastAPI, Request
        from fastapi.exceptions import RequestValidationError
        from fastapi.responses import JSONResponse
        from starlette.exceptions import HTTPException as StarletteHTTPException
        from starlette.requests import ClientDisconnect
    except ImportError:
        raise RuntimeError(
            "FastAPI is not installed. Optional API dependencies require separate owner approval."
        ) from None

    service = ReviewService(config=config, provider=provider)
    provider_semaphore = threading.BoundedSemaphore(_MAX_CONCURRENT_REVIEWS)
    app = FastAPI(
        title="BriefReady Optional Review API",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    def _json_response(body: dict[str, Any], status_code: int) -> JSONResponse:
        return JSONResponse(
            content=body,
            status_code=status_code,
            headers=dict(SAFE_RESPONSE_HEADERS),
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        request: Request,
        exc: StarletteHTTPException,
    ) -> JSONResponse:
        status_code = exc.status_code
        if status_code == 404:
            error_code, message = "not_found", "Endpoint not found."
        elif status_code == 405:
            error_code, message = "method_not_allowed", "HTTP method is not allowed."
        elif 400 <= status_code < 500:
            error_code, message = "invalid_request", "Request could not be processed."
        else:
            error_code, message = "internal_error", "Optional review service error."
        safe_log_event(
            service.logger,
            logging.WARNING if status_code < 500 else logging.ERROR,
            error_code,
            status_code=status_code,
            store=False,
        )
        return _json_response(
            SafeErrorResponse(error=error_code, message=message).to_dict(),
            status_code,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        safe_log_event(
            service.logger,
            logging.WARNING,
            "invalid_request",
            status_code=400,
            store=False,
        )
        return _json_response(
            SafeErrorResponse(
                error="invalid_request",
                message="Request is invalid.",
            ).to_dict(),
            400,
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(
        request: Request,
        exc: Exception,
    ) -> JSONResponse:
        safe_log_event(
            service.logger,
            logging.ERROR,
            "internal_error",
            status_code=500,
            store=False,
        )
        return _json_response(
            SafeErrorResponse(
                error="internal_error",
                message="Optional review service error.",
            ).to_dict(),
            500,
        )

    @app.get("/healthz", response_model=None)
    async def healthz_route(request: Request) -> JSONResponse:
        if request.url.query:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "unexpected_query_params",
                status_code=400,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="unexpected_query_params",
                    message="Query parameters are not permitted.",
                ).to_dict(),
                400,
            )

        declared_length, valid_length = validate_content_length_headers(
            request.headers.getlist("content-length")
        )
        if not valid_length:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "invalid_content_length",
                status_code=400,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="invalid_content_length",
                    message="Content-Length header must be a valid non-negative integer.",
                ).to_dict(),
                400,
            )
        if declared_length is not None and declared_length > 0:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "unexpected_body",
                status_code=400,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="unexpected_body",
                    message="Request body is not permitted on this endpoint.",
                ).to_dict(),
                400,
            )

        try:
            healthz_body = await read_bounded_body(request.stream(), 0)
        except ClientDisconnect:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "client_disconnected",
                status_code=400,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="client_disconnected",
                    message="Request ended before completion.",
                ).to_dict(),
                400,
            )
        if healthz_body is None:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "unexpected_body",
                status_code=400,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="unexpected_body",
                    message="Request body is not permitted on this endpoint.",
                ).to_dict(),
                400,
            )

        body, status = service.handle_healthz()
        return _json_response(body, status)

    @app.post("/review", response_model=None)
    async def review_route(request: Request) -> JSONResponse:
        # Operational off switch executes before inspecting headers or reading any bytes.
        if not service.config.ai_enabled:
            safe_log_event(
                service.logger,
                logging.INFO,
                "optional_review_disabled",
                status_code=503,
                ai_enabled=False,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="optional_review_disabled",
                    message="Optional review service is disabled.",
                ).to_dict(),
                503,
            )

        if service.provider is None:
            safe_log_event(
                service.logger,
                logging.ERROR,
                "provider_unavailable",
                status_code=503,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="provider_unavailable",
                    message="Optional review provider is unavailable.",
                ).to_dict(),
                503,
            )

        if request.url.query:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "unexpected_query_params",
                status_code=400,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="unexpected_query_params",
                    message="Query parameters are not permitted.",
                ).to_dict(),
                400,
            )

        content_type_values = request.headers.getlist("content-type")
        if len(content_type_values) != 1 or not validate_content_type(content_type_values[0]):
            safe_log_event(
                service.logger,
                logging.WARNING,
                "unsupported_media_type",
                status_code=415,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="unsupported_media_type",
                    message="Content-Type must be application/json.",
                ).to_dict(),
                415,
            )

        declared_length, valid_length = validate_content_length_headers(
            request.headers.getlist("content-length")
        )
        if not valid_length:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "invalid_content_length",
                status_code=400,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="invalid_content_length",
                    message="Content-Length header must be a valid non-negative integer.",
                ).to_dict(),
                400,
            )
        if declared_length is not None and declared_length > service.config.max_body_bytes:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "payload_too_large",
                status_code=413,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="payload_too_large",
                    message="Request payload exceeds the allowed size limit.",
                ).to_dict(),
                413,
            )

        try:
            raw_body = await read_bounded_body(request.stream(), service.config.max_body_bytes)
        except ClientDisconnect:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "client_disconnected",
                status_code=400,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="client_disconnected",
                    message="Request ended before completion.",
                ).to_dict(),
                400,
            )
        if raw_body is None:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "payload_too_large",
                status_code=413,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="payload_too_large",
                    message="Request payload exceeds the allowed size limit.",
                ).to_dict(),
                413,
            )
        if declared_length is not None and len(raw_body) != declared_length:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "invalid_content_length",
                status_code=400,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="invalid_content_length",
                    message="Content-Length header must match the request body length.",
                ).to_dict(),
                400,
            )

        client_ip = normalize_client_ip(request.client.host if request.client is not None else None)

        if not provider_semaphore.acquire(blocking=False):
            safe_log_event(
                service.logger,
                logging.WARNING,
                "provider_unavailable",
                status_code=503,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="provider_unavailable",
                    message="Optional review provider is temporarily busy.",
                ).to_dict(),
                503,
            )

        state_lock = threading.Lock()
        state = "pending"  # "pending" -> "running" -> "done", or "pending" -> "cancelled"
        submitted = False
        cancelled = threading.Event()

        async def _watch_disconnect() -> None:
            # The request body has already been consumed. Wake a sleeping retry on disconnect.
            try:
                if (await request.receive())["type"] == "http.disconnect":
                    cancelled.set()
            except ClientDisconnect:
                cancelled.set()

        def _run_and_release() -> tuple[dict[str, Any], int]:
            nonlocal state
            with state_lock:
                if state == "cancelled":
                    return (
                        SafeErrorResponse(
                            error="provider_unavailable",
                            message="Optional review request was cancelled before execution.",
                        ).to_dict(),
                        503,
                    )
                state = "running"
            try:
                return service.handle_review(raw_body, client_ip, cancelled=cancelled)
            finally:
                with state_lock:
                    should_release = state != "done"
                    state = "done"
                if should_release:
                    provider_semaphore.release()

        def _on_worker_done(fut: asyncio.Future[tuple[dict[str, Any], int]]) -> None:
            nonlocal state
            if fut.cancelled():
                with state_lock:
                    should_release = state == "pending"
                    if should_release:
                        state = "cancelled"
                if should_release:
                    provider_semaphore.release()
                return
            # Retrieve any unhandled exception so detached timed-out futures do not log warnings.
            fut.exception()

        watcher = None
        try:
            loop = asyncio.get_running_loop()
            if hasattr(request, "receive"):
                watcher = asyncio.create_task(_watch_disconnect())
            worker_future = loop.run_in_executor(None, _run_and_release)
            submitted = True
            worker_future.add_done_callback(_on_worker_done)
            body, status = await asyncio.wait_for(
                asyncio.shield(worker_future),
                timeout=service.config.timeout_seconds + 1.0,
            )
        except asyncio.TimeoutError:
            safe_log_event(
                service.logger,
                logging.WARNING,
                "provider_timeout",
                status_code=504,
                store=False,
            )
            return _json_response(
                SafeErrorResponse(
                    error="provider_timeout",
                    message="Optional review provider timed out.",
                ).to_dict(),
                504,
            )
        finally:
            cancelled.set()
            if not submitted:
                provider_semaphore.release()
            if watcher is not None:
                watcher.cancel()
                await asyncio.gather(watcher, return_exceptions=True)
        return _json_response(body, status)

    return app
