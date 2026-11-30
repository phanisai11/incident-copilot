"""HTTP middleware: request IDs + per-key rate limiting.

Request-ID: every request gets X-Request-ID (inbound honored if present);
echoed on the response and included in error bodies — the first thing
support asks for when debugging.

Rate limit: sliding-window per API-key hash, in-memory (single-process
deployment). 429 + Retry-After on breach. Health endpoints exempt.
"""
from __future__ import annotations

import time
import uuid
from collections import defaultdict, deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from .auth import hash_key


class RequestIDMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        request.state.request_id = rid
        response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    EXEMPT = {"/healthz", "/openapi.json", "/docs", "/redoc"}

    def __init__(self, app, per_minute: int = 240,
                 window_s: float = 60.0):
        super().__init__(app)
        self.per_minute = per_minute
        self.window = window_s
        self.hits: dict[str, deque] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        if request.url.path in self.EXEMPT or \
                not request.url.path.startswith(("/v1", "/ws")):
            return await call_next(request)
        auth = request.headers.get("authorization", "")
        ident = hash_key(auth[7:].strip()) if auth.startswith(
            "Bearer ") else request.client.host if request.client else "anon"
        now = time.time()
        dq = self.hits[ident]
        while dq and now - dq[0] > self.window:
            dq.popleft()
        if len(dq) >= self.per_minute:
            retry = int(self.window - (now - dq[0])) + 1
            return JSONResponse(
                {"detail": "rate limit exceeded",
                 "request_id": getattr(request.state,
                                       "request_id", "")},
                status_code=429,
                headers={"Retry-After": str(retry)})
        dq.append(now)
        return await call_next(request)
