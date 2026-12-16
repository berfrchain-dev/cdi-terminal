"""Stale-while-revalidate: an expired key answers at once and rebuilds in the background."""

import asyncio

from app.core import Cache


def test_expired_key_serves_last_copy_and_refreshes_in_background():
    async def scenario():
        cache = Cache()
        calls = {"n": 0}
        release = asyncio.Event()

        async def slow_loader():
            calls["n"] += 1
            if calls["n"] > 1:
                await release.wait()  # the rebuild is slow
            return calls["n"]

        first, _ = await cache.get_or_refresh("k", 0, 600, slow_loader)
        assert first == 1
        # TTL 0: already expired. The answer must not wait for the slow rebuild.
        second, stale = await asyncio.wait_for(cache.get_or_refresh("k", 0, 600, slow_loader), 0.5)
        assert (second, stale) == (1, False)
        # A second request while rebuilding does not start another rebuild.
        await cache.get_or_refresh("k", 0, 600, slow_loader)
        release.set()
        await asyncio.sleep(0.05)
        assert calls["n"] == 2
        assert cache.last_good("k") == 2

    asyncio.run(scenario())


def test_too_old_copy_loads_inline():
    async def scenario():
        cache = Cache()
        values = iter([1, 2])

        async def loader():
            return next(values)

        await cache.get_or_refresh("k", 0, 600, loader)
        # max_stale 0: the old copy is not acceptable, so the request waits for a fresh one.
        value, _ = await cache.get_or_refresh("k", 0, -1, loader)
        assert value == 2

    asyncio.run(scenario())
