"""Gi Terminal data API.

Run locally:  uvicorn app.main:app --port 8000 --no-server-header   (from backend/)
Docs:         http://localhost:8000/docs
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from . import auth, brasil, markets, painel, sources
from .config import get_settings
from .core import UpstreamError, cache, close_client
from .schemas import BrasilSnapshot, Health, NewsResponse
from .security import limiter

VERSION = "1.0.0"
log = logging.getLogger("gi.api")
settings = get_settings()
state: dict[str, Any] = {
    "started": time.monotonic(),
    "last_warm": None,
    "last_warm_errors": [],
    "last_painel_warm": None,
}


async def warm_forever(interval: int) -> None:
    """Rebuild the Brazil snapshot on a timer so no user waits for the slow BCB API."""
    while True:
        try:
            snapshot = await brasil.build_snapshot()
            cache.put("snapshot:brasil", snapshot, ttl=interval + 60)
            state["last_warm"] = datetime.now(UTC).isoformat()
            state["last_warm_errors"] = snapshot["errors"]
        except Exception:  # never let the warmer die
            log.exception("warm-up failed")
        await asyncio.sleep(interval)


async def warm_painel_forever(interval: int) -> None:
    """Rebuild the Painel every minute: the first screen after login is always ready, and
    its quotes are never more than about a minute old. Sources keep their own caches, so
    each run only refetches what expired (mostly the Yahoo quotes)."""
    while True:
        try:
            cache.put("snapshot:painel", await painel.build_painel(), ttl=painel.PAINEL_TTL)
            state["last_painel_warm"] = datetime.now(UTC).isoformat()
        except Exception:  # never let the warmer die
            log.exception("painel warm-up failed")
        await asyncio.sleep(interval)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    auth.store()  # create the auth database and tables before the first request
    warmers: list[asyncio.Task[None]] = []
    if settings.warm_interval_seconds > 0:
        warmers.append(asyncio.create_task(warm_forever(settings.warm_interval_seconds)))
    if settings.painel_warm_seconds > 0:
        warmers.append(asyncio.create_task(warm_painel_forever(settings.painel_warm_seconds)))
    yield
    for warmer in warmers:
        warmer.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await warmer
    await close_client()


app = FastAPI(
    title="Gi Terminal API",
    version=VERSION,
    description="Brazilian rates and capital flows, global markets and news, built from public sources.",
    lifespan=lifespan,
    docs_url="/docs" if settings.docs_enabled else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.docs_enabled else None,
)
app.include_router(auth.router)

# Every data route requires a signed-in session; /health and /api/auth stay public.
Session = Depends(auth.require_session)

app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_methods=["GET"],
    allow_headers=["Accept", "Content-Type"],
    allow_credentials=True,
    max_age=600,
)


@app.middleware("http")
async def security_headers(request: Request, call_next):  # type: ignore[no-untyped-def]
    started = time.perf_counter()
    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Server-Timing"] = f"app;dur={(time.perf_counter() - started) * 1000:.1f}"
    return response


@app.exception_handler(RateLimitExceeded)
async def rate_limited(_: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(
        {"error": "rate_limited", "detail": f"Limite de requisições: {exc.detail}"},
        status_code=429,
        headers={"Retry-After": "60"},
    )


@app.exception_handler(UpstreamError)
async def upstream_failed(_: Request, exc: UpstreamError) -> JSONResponse:
    # Host names only; no stack traces leave the server.
    return JSONResponse({"error": "upstream_unavailable", "detail": str(exc)}, status_code=503)


@app.exception_handler(Exception)
async def unexpected(_: Request, exc: Exception) -> JSONResponse:
    log.exception("unhandled error", exc_info=exc)
    return JSONResponse({"error": "internal_error"}, status_code=500)


def cache_headers(response: Response, max_age: int, swr: int) -> None:
    # Private: data now sits behind a login, so no shared cache (CDN) may keep a copy.
    response.headers["Cache-Control"] = f"private, max-age={max_age}, stale-while-revalidate={swr}"


@app.get("/health", response_model=Health, tags=["ops"])
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "version": VERSION,
        "uptimeSeconds": round(time.monotonic() - state["started"], 1),
        "cache": cache.status(),
        "lastWarm": state["last_warm"],
        "lastWarmErrors": state["last_warm_errors"],
    }


@app.get("/api/painel", tags=["dashboard"], dependencies=[Session])
async def get_painel(response: Response) -> dict[str, Any]:
    """First screen: market strip, rates and DI curve, FX flow, calendar and summary."""
    cache_headers(response, 30, 120)
    return await painel.get_painel()


@app.get("/api/brasil", response_model=BrasilSnapshot, tags=["brazil"], dependencies=[Session])
async def get_brasil(response: Response) -> dict[str, Any]:
    """Rates, inflation, expectations, capital flows and outflow-pressure signals."""
    cache_headers(response, 300, 3600)
    return await brasil.get_snapshot()


@app.get("/api/market-data", tags=["markets"], dependencies=[Session])
async def get_market_data(response: Response) -> dict[str, Any]:
    """Global indices, in the shape the terminal market table reads."""
    data, stale = await markets.get_markets()
    cache_headers(response, 60, 300)
    return {
        **data,
        "source": "yahoo",
        "dataSource": "yahoo",
        "fromRedis": False,
        "isFromRedis": False,
        "stale": stale,
        "lastUpdated": datetime.now(UTC).isoformat(),
    }


@app.get("/api/history", tags=["markets"], dependencies=[Session])
async def get_history(
    response: Response,
    index_id: Annotated[str, Query(alias="id", min_length=1, max_length=40)],
    range_: Annotated[
        Literal["1D", "1W", "1M", "3M", "YTD", "1Y"], Query(alias="range")
    ] = "1M",
) -> dict[str, Any]:
    """Daily closes of one global-table index over a range (RMI screen)."""
    try:
        data = await markets.get_history(index_id, range_)
    except KeyError:
        raise HTTPException(status_code=404, detail="Índice não encontrado.") from None
    cache_headers(response, 60, 300)
    return data


NewsQuery = Annotated[
    str,
    Query(
        min_length=2,
        max_length=120,
        # Letters (any language), digits, spaces and light punctuation only.
        pattern=r"^[\w\s.,'&+\-]+$",
        description="Search term",
    ),
]


@app.get("/api/news", response_model=NewsResponse, tags=["news"], dependencies=[Session])
async def get_news(response: Response, q: NewsQuery = "mercado financeiro Brasil") -> Any:
    """News from the last 7 days, from the Google News RSS feed."""
    query = " ".join(q.split())
    try:
        items, stale = await cache.get_or_load(
            f"news:{query.lower()}", 600, lambda: sources.fetch_news(query)
        )
    except UpstreamError as exc:
        return JSONResponse({"items": [], "stale": False, "error": str(exc)}, status_code=502)
    cache_headers(response, 600, 3600)
    return {"items": items, "stale": stale}
