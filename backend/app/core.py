"""Shared plumbing: dates, the upstream HTTP client and the cache."""

from __future__ import annotations

import asyncio
import time
from collections import defaultdict
from collections.abc import Awaitable, Callable
from datetime import date, datetime, timedelta
from typing import Any, TypeVar
from zoneinfo import ZoneInfo

import httpx

T = TypeVar("T")

BR_TZ = ZoneInfo("America/Sao_Paulo")
BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)

# ---------------------------------------------------------------- dates


def today_iso() -> str:
    return datetime.now(BR_TZ).date().isoformat()


def iso_days_ago(days: int) -> str:
    return (datetime.now(BR_TZ).date() - timedelta(days=days)).isoformat()


def iso_to_bcb(iso: str) -> str:
    y, m, d = iso.split("-")
    return f"{d}/{m}/{y}"


def bcb_to_iso(bcb: str) -> str:
    d, m, y = bcb.split("/")
    return f"{y}-{m}-{d}"


def weekday(iso: str) -> int:
    """Monday is 0, as in date.weekday()."""
    return date.fromisoformat(iso).weekday()


# ---------------------------------------------------------------- HTTP


class UpstreamError(Exception):
    """An upstream source failed after retries. The message names the host."""


_client: httpx.AsyncClient | None = None


def get_client() -> httpx.AsyncClient:
    # One pooled client for the process: keep-alive connections make repeat calls fast.
    global _client
    if _client is None:
        _client = httpx.AsyncClient(
            timeout=httpx.Timeout(25.0, connect=10.0),
            limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
            follow_redirects=True,
            headers={"User-Agent": "GiTerminal/1.0"},
        )
    return _client


async def close_client() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


async def fetch_with_retry(
    url: str,
    parse: Callable[[httpx.Response], T],
    *,
    attempts: int = 3,
    timeout: float = 25.0,
    headers: dict[str, str] | None = None,
    params: dict[str, Any] | None = None,
    method: str = "GET",
    json: Any = None,
) -> T:
    """Request with retries. Parsing happens inside the loop: the BCB API sometimes answers
    200 with an HTML error page, and that must count as a failed attempt."""
    last: Exception | None = None
    for i in range(attempts):
        try:
            res = await get_client().request(
                method, url, headers=headers, params=params, json=json, timeout=timeout
            )
            if res.status_code >= 400:
                raise UpstreamError(f"HTTP {res.status_code}")
            return parse(res)
        except (httpx.HTTPError, UpstreamError, ValueError, KeyError, TypeError, IndexError) as exc:
            last = exc
            if i < attempts - 1:
                await asyncio.sleep(0.6 * 2**i)
    host = httpx.URL(url).host
    raise UpstreamError(f"{host}: {type(last).__name__}: {last}")


# ---------------------------------------------------------------- cache

LAST_GOOD_SECONDS = 30 * 24 * 3600


class Cache:
    """In-process TTL cache with a last-good fallback and single-flight loading.

    - fresh: served while younger than its TTL.
    - last good: kept 30 days and served (flagged stale) when the source fails.
    - single-flight: concurrent requests for the same key share one upstream call,
      so a burst of users never fans out into a burst on the BCB API.
    Per process: with several workers each keeps its own copy, which is fine for this load.
    """

    def __init__(self) -> None:
        self._fresh: dict[str, tuple[Any, float]] = {}
        self._last: dict[str, tuple[Any, float]] = {}
        self._locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
        # Keys being rebuilt in the background, and the tasks doing it (held so they are
        # not garbage-collected mid-flight).
        self._refreshing: set[str] = set()
        self._tasks: set[asyncio.Task[Any]] = set()

    async def get_or_refresh(
        self, key: str, ttl: float, max_stale: float, loader: Callable[[], Awaitable[T]]
    ) -> tuple[T, bool]:
        """Stale-while-revalidate. Past its TTL, a key still younger than max_stale seconds
        is answered from the last good copy at once while one background task rebuilds it,
        so no request waits on a slow rebuild. Older or missing keys load inline."""
        hit = self._fresh_hit(key)
        if hit is not None:
            return hit, False
        last = self._last.get(key)
        if last is not None and time.time() - last[1] <= max_stale:
            if key not in self._refreshing:
                self._refreshing.add(key)
                task = asyncio.create_task(self._refresh(key, ttl, loader))
                self._tasks.add(task)
                task.add_done_callback(self._tasks.discard)
            return last[0], False
        return await self.get_or_load(key, ttl, loader)

    async def _refresh(self, key: str, ttl: float, loader: Callable[[], Awaitable[Any]]) -> None:
        try:
            await self.get_or_load(key, ttl, loader)
        except Exception:  # the last good copy keeps serving; the next request retries
            pass
        finally:
            self._refreshing.discard(key)

    def _fresh_hit(self, key: str) -> Any | None:
        hit = self._fresh.get(key)
        if hit and hit[1] > time.monotonic():
            return hit[0]
        return None

    def last_good(self, key: str) -> Any | None:
        hit = self._last.get(key)
        if hit and time.time() - hit[1] < LAST_GOOD_SECONDS:
            return hit[0]
        return None

    async def get_or_load(
        self, key: str, ttl: float, loader: Callable[[], Awaitable[T]]
    ) -> tuple[T, bool]:
        """Returns (data, stale)."""
        hit = self._fresh_hit(key)
        if hit is not None:
            return hit, False
        async with self._locks[key]:
            hit = self._fresh_hit(key)
            if hit is not None:
                return hit, False
            try:
                data = await loader()
            except Exception:
                last = self.last_good(key)
                if last is not None:
                    return last, True
                raise
            self._fresh[key] = (data, time.monotonic() + ttl)
            self._last[key] = (data, time.time())
            return data, False

    def put(self, key: str, data: Any, ttl: float) -> None:
        """Store a value built elsewhere (the background warmer)."""
        self._fresh[key] = (data, time.monotonic() + ttl)
        self._last[key] = (data, time.time())

    def status(self) -> dict[str, Any]:
        now = time.monotonic()
        return {
            "keys": len(self._last),
            "fresh": sum(1 for _, exp in self._fresh.values() if exp > now),
        }

    def clear(self) -> None:
        self._fresh.clear()
        self._last.clear()


cache = Cache()
