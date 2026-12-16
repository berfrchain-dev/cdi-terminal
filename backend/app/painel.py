"""Painel: the first screen. Market strip, rates with the DI curve, FX flow, agenda, and a
plain-Portuguese brief of what changed, built by rules from the data (no paid LLM).

Design goal: every figure ships with its explanation, and the screen reads in 30 seconds.
"""

from __future__ import annotations

import asyncio
import statistics
from datetime import UTC, date, datetime, timedelta
from typing import Any

from . import sources
from .brasil import fmt, on_or_before, pct
from .config import get_settings
from .core import BR_TZ, cache, iso_days_ago, today_iso

HOUR = 3600

# (id, label, Yahoo symbol, unit, note). SMLL has no daily history on Yahoo, so the SMAL11
# ETF (which tracks it) stands in and the note says so.
STRIP = [
    ("ibov", "Ibovespa", "^BVSP", "pts", None),
    ("smll", "Small caps BR", "SMAL11.SA", "R$", "ETF SMAL11, que replica o SMLL"),
    ("spx", "S&P 500", "^GSPC", "pts", None),
    ("dow", "Dow Jones", "^DJI", "pts", None),
    ("ndx", "Nasdaq", "^IXIC", "pts", None),
    ("rut", "Russell 2000", "^RUT", "pts", "Small caps EUA"),
    ("usdbrl", "Dólar", "USDBRL=X", "R$", None),
    ("eurbrl", "Euro", "EURBRL=X", "R$", None),
]
# Context series for the brief, not shown in the strip.
CONTEXT = {"dxy": "DX-Y.NYB", "ewz": "EWZ"}

MONTHS_PT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]


def _label_maturity(iso: str) -> str:
    return f"{MONTHS_PT[int(iso[5:7]) - 1]}/{iso[2:4]}"


# ---------------------------------------------------------------- market strip


def daily_returns(closes: list[dict[str, Any]]) -> list[float]:
    vals = [c["value"] for c in closes]
    return [(b / a - 1) * 100 for a, b in zip(vals, vals[1:]) if a]


def strip_item(item: tuple, chart: dict[str, Any] | None) -> dict[str, Any]:
    key, label, symbol, unit, note = item
    base = {"id": key, "label": label, "symbol": symbol, "unit": unit, "note": note}
    if not chart:
        return {**base, "value": None}
    closes = chart["closes"]
    value = chart["price"]
    prev = closes[-2]["value"] if len(closes) > 1 else value
    d1 = (value / prev - 1) * 100 if prev else None
    m1_base = on_or_before(closes, iso_days_ago(30))
    ytd_base = on_or_before(closes, f"{int(today_iso()[:4]) - 1}-12-31")
    window = closes[-252:]
    # How unusual is today's move? Standard deviation of daily returns over the last year.
    rets = daily_returns(window)
    sigma = statistics.pstdev(rets) if len(rets) > 20 else None
    return {
        **base,
        "value": value,
        "d1": d1,
        "m1": pct(m1_base["value"], value) if m1_base else None,
        "ytd": pct(ytd_base["value"], value) if ytd_base else None,
        "hi52": max(c["value"] for c in window),
        "lo52": min(c["value"] for c in window),
        "z": d1 / sigma if d1 is not None and sigma else None,
        "spark": [c["value"] for c in closes[-30:]],
        "asOf": chart.get("marketTime"),
    }


async def _chart(symbol: str) -> dict[str, Any] | None:
    try:
        data, _ = await cache.get_or_load(
            f"yahoo:{symbol}:1y", 120, lambda: sources.fetch_yahoo_chart(symbol, "1y")
        )
        return data
    except Exception:
        return None


# ---------------------------------------------------------------- DI curve


async def _curve_on(iso: str) -> list:
    if date.fromisoformat(iso).weekday() >= 5:
        return []
    # Past days never change: cache a week. Recent days may still be filling in.
    ttl = 1800 if iso >= iso_days_ago(1) else 7 * 24 * HOUR
    try:
        curve, _ = await cache.get_or_load(
            f"b3:di:{iso}", ttl, lambda: sources.fetch_di_curve(iso)
        )
        return curve
    except Exception:
        return []


async def _curve_on_or_before(
    target_iso: str, max_back: int = 7, forward: bool = False
) -> tuple[str, list] | None:
    """Nearest trading day with a published DI curve: first at or before target; with
    forward=True, then after it (B3 keeps only ~32 days, so D-30 can fall off the edge).
    The caller shows the date actually used."""
    target = date.fromisoformat(target_iso)
    steps = [-i for i in range(max_back)] + ([i for i in range(1, max_back)] if forward else [])
    for step in steps:
        iso = (target + timedelta(days=step)).isoformat()
        if iso > today_iso():
            continue
        curve = await _curve_on(iso)
        if curve:
            return iso, curve
    return None


def _pick(curve: list[dict[str, Any]], maturity: str) -> dict[str, Any] | None:
    return next((c for c in curve if c["maturity"] == maturity), None)


def _vertices(curve: list[dict[str, Any]], ref_iso: str) -> list[dict[str, Any]]:
    """A readable curve: the next three months, then every January and July out to 10 years."""
    ref = date.fromisoformat(ref_iso)
    out = []
    for i, c in enumerate(curve):
        years = (date.fromisoformat(c["maturity"]) - ref).days / 365.25
        if years <= 0 or years > 10.5:
            continue
        if i < 3 or c["maturity"][5:7] in ("01", "07"):
            out.append({**c, "years": round(years, 2), "label": _label_maturity(c["maturity"])})
    return out


async def _di_block() -> dict[str, Any] | None:
    latest = await _curve_on_or_before(iso_days_ago(0))
    if not latest:
        return None
    day, curve = latest
    ref = date.fromisoformat(day)
    prev, w1, m1 = await asyncio.gather(
        _curve_on_or_before((ref - timedelta(days=1)).isoformat()),
        _curve_on_or_before((ref - timedelta(days=7)).isoformat()),
        _curve_on_or_before((ref - timedelta(days=30)).isoformat(), forward=True),
    )
    vertices = _vertices(curve, day)

    def series(other: tuple[str, list] | None) -> dict[str, Any] | None:
        if not other:
            return None
        points = [
            {"maturity": v["maturity"], "rate": p["rate"]}
            for v in vertices
            if (p := _pick(other[1], v["maturity"]))
        ]
        return {"asOf": other[0], "points": points}

    # Anchors: the first January at least 6 months out, and the January closest to 5 years.
    jans = [v for v in vertices if v["maturity"][5:7] == "01" and v["years"] >= 0.5]

    def anchor(v: dict[str, Any] | None) -> dict[str, Any] | None:
        if not v:
            return None

        def bp(other: tuple[str, list] | None) -> int | None:
            p = _pick(other[1], v["maturity"]) if other else None
            return round((v["rate"] - p["rate"]) * 100) if p else None

        return {
            "ticker": v["ticker"],
            "label": f"DI {v['label']}",
            "rate": v["rate"],
            "d1bp": bp(prev),
            "w1bp": bp(w1),
            "m1bp": bp(m1),
        }

    return {
        "asOf": day,
        "vertices": vertices,
        "w1": series(w1),
        "m1": series(m1),
        "short": anchor(jans[0] if jans else None),
        "long": anchor(min(jans, key=lambda v: abs(v["years"] - 5)) if jans else None),
    }


async def _safe(key: str, ttl: float, loader) -> Any:
    try:
        data, _ = await cache.get_or_load(key, ttl, loader)
        return data
    except Exception:
        return None


async def build_rates() -> dict[str, Any]:
    di, selic, cdi, dff, dgs2, dgs10, focus = await asyncio.gather(
        _di_block(),
        _safe("sgs:432:60", HOUR, lambda: sources.fetch_sgs(432, iso_days_ago(60))),
        _safe("sgs:4389:30", HOUR, lambda: sources.fetch_sgs(4389, iso_days_ago(30))),
        _safe("fred:DFF:90", 6 * HOUR, lambda: sources.fetch_fred("DFF", iso_days_ago(90))),
        _safe("fred:DGS2:90", 6 * HOUR, lambda: sources.fetch_fred("DGS2", iso_days_ago(90))),
        _safe("fred:DGS10:90", 6 * HOUR, lambda: sources.fetch_fred("DGS10", iso_days_ago(90))),
        _safe("focus:copom", 6 * HOUR, sources.fetch_focus_copom),
    )

    def us(points: list[dict[str, Any]] | None, label: str) -> dict[str, Any] | None:
        if not points:
            return None
        last = points[-1]
        prev = points[-2] if len(points) > 1 else None
        m1 = on_or_before(points, iso_days_ago(30))
        return {
            "label": label,
            "rate": last["value"],
            "asOf": last["date"],
            "d1bp": round((last["value"] - prev["value"]) * 100) if prev else None,
            "m1bp": round((last["value"] - m1["value"]) * 100) if m1 else None,
        }

    selic_now = selic[-1]["value"] if selic else None
    fed_now = dff[-1]["value"] if dff else None
    # No public API publishes Copom dates; an admin can list them once a year (COPOM_DATES).
    dates = sorted(d.strip() for d in get_settings().copom_dates.split(",") if d.strip())
    next_date = next((d for d in dates if d >= today_iso()), None)
    return {
        "selic": {"rate": selic_now, "asOf": selic[-1]["date"] if selic else None},
        "cdi": {"rate": cdi[-1]["value"] if cdi else None, "asOf": cdi[-1]["date"] if cdi else None},
        "copom": {**focus, "date": next_date} if focus else None,
        "di": di,
        "us": [
            x
            for x in (us(dff, "Fed Funds"), us(dgs2, "Treasury 2 anos"), us(dgs10, "Treasury 10 anos"))
            if x
        ],
        "differential": selic_now - fed_now if selic_now is not None and fed_now is not None else None,
    }


# ---------------------------------------------------------------- FX flow


async def build_flow() -> dict[str, Any] | None:
    total = await _safe(
        "sgs:13961:800", 6 * HOUR, lambda: sources.fetch_sgs(13961, iso_days_ago(800))
    )
    if not total:
        return None
    last = total[-1]
    year = int(last["date"][:4])
    ytd = sum(p["value"] for p in total if p["date"] >= f"{year}-01-01")
    # Same calendar window last year, so the comparison is like for like.
    same_day_prev = f"{year - 1}{last['date'][4:]}"
    ytd_prev = sum(p["value"] for p in total if f"{year - 1}-01-01" <= p["date"] <= same_day_prev)
    weeks: dict[str, float] = {}
    for p in total:
        d = date.fromisoformat(p["date"])
        key = (d - timedelta(days=d.weekday())).isoformat()
        weeks[key] = weeks.get(key, 0.0) + p["value"]
    weekly = [{"week": k, "total": v} for k, v in sorted(weeks.items())][-12:]
    return {"asOf": last["date"], "ytd": ytd, "ytdPrev": ytd_prev, "weekly": weekly, "year": year}


# ---------------------------------------------------------------- agenda

US_TITLES = {
    "Federal Funds Rate": "Decisão de juros do Fed (FOMC)",
    "FOMC Statement": "Comunicado do FOMC",
    "FOMC Press Conference": "Entrevista do presidente do Fed",
    "Non-Farm Employment Change": "Payroll (empregos fora do agro)",
    "CPI m/m": "Inflação ao consumidor EUA (CPI) m/m",
    "Core CPI m/m": "Núcleo do CPI m/m",
    "Advance GDP q/q": "PIB EUA (prévia) t/t",
    "Core PCE Price Index m/m": "Núcleo do PCE m/m",
    "Unemployment Rate": "Taxa de desemprego EUA",
}


async def build_agenda() -> list[dict[str, Any]]:
    today = today_iso()
    until = (date.fromisoformat(today) + timedelta(days=14)).isoformat()
    us, br = await asyncio.gather(
        _safe("cal:us", HOUR, sources.fetch_us_calendar),
        _safe(f"cal:br:{today}", 12 * HOUR, lambda: sources.fetch_ibge_calendar(today, until)),
    )
    events = [
        {
            "country": "EUA",
            "title": US_TITLES.get(e["title"], e["title"]),
            "date": e["date"],
            "consensus": e["forecast"],
            "previous": e["previous"],
        }
        for e in us or []
    ] + [
        {"country": "Brasil", "title": e["title"], "date": e["date"], "consensus": None, "previous": None}
        for e in br or []
    ]
    now = datetime.now(UTC)
    upcoming = [
        e for e in events if e["date"] and datetime.fromisoformat(e["date"]) >= now - timedelta(hours=6)
    ]
    return sorted(upcoming, key=lambda e: datetime.fromisoformat(e["date"]))[:10]


# ---------------------------------------------------------------- brief


def _signed(v: float, digits: int = 1, suffix: str = "%") -> str:
    return f"{'+' if v > 0 else ''}{fmt(v, digits)}{suffix}"


def _tone(item: dict) -> str:
    d1 = item.get("d1")
    if d1 is None:
        return "neutral"
    return "positive" if d1 > 0 else "negative" if d1 < 0 else "neutral"


def build_brief(
    strip: dict[str, dict], context: dict[str, dict], rates: dict, flow: dict | None, agenda: list
) -> list[dict[str, str]]:
    lines: list[dict[str, str]] = []

    usd, dxy = strip.get("usdbrl"), context.get("dxy")
    if usd and usd.get("d1") is not None:
        text = f"Dólar {_signed(usd['d1'], 2)} a R$ {fmt(usd['value'], 4)}"
        if dxy and dxy.get("d1") is not None:
            gap = usd["d1"] - dxy["d1"]
            text += (
                f"; o dólar global (DXY) variou {_signed(dxy['d1'], 2)}, então o movimento é "
                + ("principalmente doméstico." if abs(gap) > 0.5 else "em linha com o exterior.")
            )
        else:
            text += "."
        lines.append({"topic": "Câmbio", "text": text, "tone": _tone(usd)})

    ibov, spx = strip.get("ibov"), strip.get("spx")
    if ibov and ibov.get("d1") is not None:
        text = f"Ibovespa {_signed(ibov['d1'])} a {fmt(ibov['value'], 0)} pontos"
        if spx and spx.get("d1") is not None:
            text += f"; S&P 500 {_signed(spx['d1'])}."
            if ibov["d1"] < -1 and spx["d1"] > -0.3:
                text += " Queda concentrada no Brasil."
            elif ibov["d1"] > 1 and spx["d1"] < 0.3:
                text += " Alta concentrada no Brasil."
        else:
            text += "."
        lines.append({"topic": "Bolsa", "text": text, "tone": _tone(ibov)})

    di = (rates or {}).get("di") or {}
    short, long_ = di.get("short"), di.get("long")
    if short and long_ and short.get("d1bp") is not None and long_.get("d1bp") is not None:
        slope = long_["d1bp"] - short["d1bp"]
        shape = (
            "a curva inclinou" if slope > 3 else "a curva achatou" if slope < -3 else "a curva andou em paralelo"
        )
        # The DI file is published after the close, so say which session it is.
        session = f"{di['asOf'][8:10]}/{di['asOf'][5:7]}"
        lines.append(
            {
                "topic": "Juros",
                "text": f"No fechamento de {session}, "
                f"{short['label']} {_signed(short['d1bp'], 0, ' bp')} a {fmt(short['rate'], 2)}%, "
                f"{long_['label']} {_signed(long_['d1bp'], 0, ' bp')} a {fmt(long_['rate'], 2)}%: {shape}.",
                "tone": "neutral",
            }
        )

    copom, selic = (rates or {}).get("copom"), ((rates or {}).get("selic") or {}).get("rate")
    if copom and selic is not None:
        move = round((copom["median"] - selic) * 100)
        what = "manutenção" if move == 0 else (f"corte de {-move} bp" if move < 0 else f"alta de {move} bp")
        lines.append(
            {
                "topic": "Copom",
                "text": f"Focus espera {what} na próxima reunião ({copom['meeting']}), "
                f"com a Selic em {fmt(copom['median'], 2)}%.",
                "tone": "neutral",
            }
        )

    if flow and flow.get("weekly"):
        wk = flow["weekly"][-1]
        lines.append(
            {
                "topic": "Fluxo",
                "text": f"Fluxo cambial na semana de {wk['week'][8:10]}/{wk['week'][5:7]}: "
                f"US$ {fmt(wk['total'] / 1000, 2)} bi. No ano, US$ {fmt(flow['ytd'] / 1000, 1)} bi, "
                f"contra US$ {fmt(flow['ytdPrev'] / 1000, 1)} bi no mesmo período de {flow['year'] - 1}.",
                "tone": "positive" if wk["total"] > 0 else "negative",
            }
        )

    nxt = next((e for e in agenda if e["country"] == "EUA" and e.get("consensus")), None) or (
        agenda[0] if agenda else None
    )
    if nxt:
        when = datetime.fromisoformat(nxt["date"]).astimezone(BR_TZ).strftime("%d/%m %H:%M")
        cons = f" (consenso {nxt['consensus']})" if nxt.get("consensus") else ""
        lines.append(
            {"topic": "Agenda", "text": f"Próximo destaque: {nxt['title']} em {when}{cons}.", "tone": "neutral"}
        )

    return lines


# ---------------------------------------------------------------- assembly


async def build_painel() -> dict[str, Any]:
    symbols = [s for _, _, s, _, _ in STRIP] + list(CONTEXT.values())
    chart_list, (rates, flow, agenda) = await asyncio.gather(
        asyncio.gather(*(_chart(s) for s in symbols)),
        asyncio.gather(build_rates(), build_flow(), build_agenda()),
    )
    charts = dict(zip(symbols, chart_list))
    strip = [strip_item(item, charts.get(item[2])) for item in STRIP]
    context = {k: strip_item((k, k, sym, "pts", None), charts.get(sym)) for k, sym in CONTEXT.items()}
    return {
        "generatedAt": datetime.now(UTC).isoformat(),
        "delayNote": "Cotações com atraso de cerca de 15 minutos (Yahoo Finance).",
        "brief": build_brief({s["id"]: s for s in strip}, context, rates, flow, agenda),
        "strip": strip,
        "rates": rates,
        "flow": flow,
        "agenda": agenda,
    }


# Quotes refresh every minute, but a full rebuild (Yahoo, B3 DI files, BCB) can take seconds.
# Users get the last copy at once (up to 15 min old, normally under 1 min thanks to the
# warmer) while it rebuilds in the background.
PAINEL_TTL = 60
PAINEL_MAX_STALE = 15 * 60


async def get_painel() -> dict[str, Any]:
    data, _ = await cache.get_or_refresh(
        "snapshot:painel", PAINEL_TTL, PAINEL_MAX_STALE, build_painel
    )
    return data
