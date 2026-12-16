"""Global index quotes from Yahoo Finance (no key). Ported from lib/market-quotes.ts.

The response keeps the shape the Next.js market table already reads.
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Any
from zoneinfo import ZoneInfo

from . import sources
from .core import UpstreamError, cache, today_iso

REGIONS: dict[str, list[tuple[str, str]]] = {
    "americas": [
        ("DOW JONES", "^DJI"),
        ("S&P 500", "^GSPC"),
        ("NASDAQ", "^IXIC"),
        ("S&P/TSX Comp", "^GSPTSE"),
        ("S&P/BMV IPC", "^MXX"),
        ("IBOVESPA", "^BVSP"),
    ],
    "emea": [
        ("Euro Stoxx 50", "^STOXX50E"),
        ("FTSE 100", "^FTSE"),
        ("CAC 40", "^FCHI"),
        ("DAX", "^GDAXI"),
        ("IBEX 35", "^IBEX"),
        ("FTSE MIB", "FTSEMIB.MI"),
        ("OMX STKH30", "^OMX"),
        ("SWISS MKT", "^SSMI"),
    ],
    "asiaPacific": [
        ("NIKKEI", "^N225"),
        ("HANG SENG", "^HSI"),
        # Yahoo serves only the last tick for CSI 300 (000300.SS), no history, so YTD and
        # sparklines would be fake. Shanghai Composite has full daily history.
        ("SSE COMP", "000001.SS"),
        ("S&P/ASX 200", "^AXJO"),
    ],
}
REGION_PREFIX = {"americas": "1", "emea": "2", "asiaPacific": "3"}
QUOTE_TTL = 120
FX_TTL = 1800
MARKETS_TTL = 60
SP_TZ = ZoneInfo("America/Sao_Paulo")


def _on_or_before(points: list[dict[str, Any]], iso: str) -> float | None:
    for p in reversed(points):
        if p["date"] <= iso:
            return p["value"]
    return None


def _sparklines(closes: list[dict[str, Any]]) -> tuple[list[float], list[float]]:
    # Both halves share one scale so the two mini charts are comparable.
    window = [p["value"] for p in closes[-16:]]
    lo = min(window)
    span = (max(window) - lo) or 1.0
    norm = [(v - lo) / span for v in window]
    return norm[:8], norm[8:]


def to_market_item(
    name: str, num: str, chart: dict[str, Any], fx: dict[str, float] | None
) -> dict[str, Any]:
    closes, volumes = chart["closes"], chart["volumes"]
    value = chart["price"]
    prev_close = closes[-2]["value"] if len(closes) > 1 else value
    change = value - prev_close

    last_year_end = f"{int(today_iso()[:4]) - 1}-12-31"
    year_start = _on_or_before(closes, last_year_end)
    ytd = (value / year_start - 1) * 100 if year_start else 0.0
    # fx is "local currency per USD", so dividing converts the index to dollars.
    ytd_cur = (
        (value / fx["now"] / (year_start / fx["yearStart"]) - 1) * 100
        if year_start and fx
        else ytd
    )

    # Volume vs 20-day average. Intraday the last bar is partial, so this reads low until the
    # session closes. Many indices report no volume at all (shown as 0).
    last_volume = volumes[-1] if volumes else 0
    prior = [v for v in volumes[-21:-1] if v > 0]
    avg_volume = sum(prior) / len(prior) if prior else 0
    avat = (last_volume / avg_volume - 1) * 100 if avg_volume > 0 and last_volume > 0 else 0.0

    spark1, spark2 = _sparklines(closes)
    market_time = chart.get("marketTime")
    time_label = (
        datetime.fromisoformat(market_time).astimezone(SP_TZ).strftime("%H:%M")
        if market_time
        else "--:--"
    )
    return {
        "id": name,
        "num": num,
        "rmi": "□",
        "value": round(value, 2),
        "change": round(change, 2),
        "pctChange": round(change / prev_close * 100, 2) if prev_close else 0.0,
        "avat": round(avat, 2),
        "time": time_label,
        "ytd": round(ytd, 2),
        "ytdCur": round(ytd_cur, 2),
        "sparkline1": spark1,
        "sparkline2": spark2,
        "lastUpdated": datetime.now(UTC).isoformat(),
    }


async def build_markets() -> dict[str, Any]:
    errors: list[str] = []
    semaphore = asyncio.Semaphore(8)

    async def quote(symbol: str, ttl: float) -> dict[str, Any] | None:
        try:
            async with semaphore:
                data, _ = await cache.get_or_load(
                    f"yahoo:{symbol}:1y", ttl, lambda: sources.fetch_yahoo_chart(symbol, "1y")
                )
            return data
        except Exception as exc:
            errors.append(f"{symbol}: {exc}")
            return None

    symbols = [s for items in REGIONS.values() for _, s in items]
    charts = dict(zip(symbols, await asyncio.gather(*(quote(s, QUOTE_TTL) for s in symbols))))

    currencies = sorted(
        {c["currency"] for c in charts.values() if c and c.get("currency") not in (None, "USD")}
    )
    last_year_end = f"{int(today_iso()[:4]) - 1}-12-31"
    fx_charts = dict(
        zip(currencies, await asyncio.gather(*(quote(f"{cur}=X", FX_TTL) for cur in currencies)))
    )
    fx_by_currency: dict[str, dict[str, float]] = {}
    for cur, fx in fx_charts.items():
        if fx:
            start = _on_or_before(fx["closes"], last_year_end)
            if start:
                fx_by_currency[cur] = {"now": fx["price"], "yearStart": start}

    result: dict[str, Any] = {}
    total = 0
    for region, items in REGIONS.items():
        rows = []
        for i, (name, symbol) in enumerate(items):
            chart = charts.get(symbol)
            if not chart:  # a failed quote is left out instead of showing an invented number
                continue
            fx = fx_by_currency.get(chart.get("currency") or "")
            rows.append(to_market_item(name, f"{REGION_PREFIX[region]}{i + 1})", chart, fx))
        result[region] = rows
        total += len(rows)
    if total == 0:
        # Raising lets the cache serve the last good copy instead of storing an empty table.
        raise UpstreamError("; ".join(errors) or "no quotes")
    result["quoteErrors"] = "; ".join(errors) if errors else None
    return result


async def get_markets() -> tuple[dict[str, Any], bool]:
    return await cache.get_or_load("snapshot:markets", MARKETS_TTL, build_markets)


# ---------------------------------------------------------------- history (RMI screen)

# Only indices listed above can be requested: the route never forwards free text to Yahoo.
SYMBOLS: dict[str, str] = {name: symbol for rows in REGIONS.values() for name, symbol in rows}

# Screen range -> (Yahoo range, interval, cache seconds). Intraday bars for 1D and 1W.
HISTORY_RANGES: dict[str, tuple[str, str, int]] = {
    "1D": ("1d", "5m", 120),
    "1W": ("5d", "30m", 300),
    "1M": ("1mo", "1d", 900),
    "3M": ("3mo", "1d", 900),
    "YTD": ("ytd", "1d", 900),
    "1Y": ("1y", "1d", 900),
}


async def get_history(name: str, range_: str) -> dict[str, Any]:
    """Closing prices of one index over a screen range. Raises KeyError for unknown input."""
    symbol = SYMBOLS[name]
    yahoo_range, interval, ttl = HISTORY_RANGES[range_]
    chart, stale = await cache.get_or_load(
        f"yahoo:{symbol}:{yahoo_range}:{interval}",
        ttl,
        lambda: sources.fetch_yahoo_chart(symbol, yahoo_range, interval),
    )
    intraday = interval != "1d"
    points = [
        {"t": c["time"] if intraday else c["date"], "v": round(c["value"], 4)}
        for c in chart["closes"]
    ]
    # Daily series often lack today's bar until the session closes: add it from the live quote.
    market_time = chart.get("marketTime")
    if not intraday and market_time and chart.get("price") and points:
        today = market_time[:10]
        if today > points[-1]["t"]:
            points.append({"t": today, "v": round(float(chart["price"]), 4)})
    return {
        "id": name,
        "symbol": symbol,
        "range": range_,
        "intraday": intraday,
        "stale": stale,
        "points": points,
    }
