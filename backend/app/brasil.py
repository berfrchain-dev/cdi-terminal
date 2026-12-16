"""Brazil snapshot: interest rates and capital-flight indicators.

Ported from the Next.js lib/brasil/snapshot.ts; the response shape is schemas.BrasilSnapshot.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable, Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any

from . import sources
from .config import get_settings
from .core import cache, iso_days_ago, today_iso, weekday

HOUR = 3600

# BCB SGS series codes. Balance-of-payments series are monthly, in US$ millions,
# and are published roughly 4 weeks after the month closes.
SGS = {
    "selic_meta": 432,
    "selic_monthly": 4189,  # Selic accumulated in the month, annualized (base 252)
    "cdi": 4389,
    "ipca_12m": 13522,
    "ptax": 1,  # USD/BRL PTAX, sell
    "reserves": 13621,  # international reserves, daily, US$ mi
    "fdi": 22885,  # IDP (foreign direct investment into Brazil), net
    "portfolio_total": 22924,  # foreign portfolio investment (liabilities), net
    "portfolio_equity": 22927,
    "portfolio_debt": 22939,
    "profits_remitted": 22814,  # profits and dividends remitted abroad (expense)
    # Contracted FX flow ("fluxo cambial"), daily, US$ mi, net (inflow positive).
    # Published weekly on Wednesdays; recent days get revised.
    "fx_total": 13961,
    "fx_commercial": 13967,
    "fx_financial": 13970,
}

# Capital-flight monitor thresholds. Heuristics to flag stress, not an official model.
# The UI shows each rule next to its signal.
THRESHOLDS = {
    "portfolio3m": {"alerta": 0, "critico": -5000},  # US$ mi, sum of last 3 months
    "fx30d": {"alerta": 3, "critico": 7},  # % rise of USD/BRL in 30 days
    "reserves30d": {"alerta": -1, "critico": -3},  # % change in 30 days
    "fdi12m": {"alerta": -15, "critico": -30},  # % change, last 12m vs previous 12m
    "rate_differential": {"alerta": 6, "critico": 4},  # Selic minus Fed Funds, pp
    "ewz30d": {"alerta": -5, "critico": -10},  # % change in 30 days
    "fx_flow30d": {"alerta": -3000, "critico": -8000},  # US$ mi, contracted FX flow
    "b3_foreign30d": {"alerta": 0, "critico": -10000},  # R$ mi, foreign flow on B3
}

Point = dict[str, Any]


# ---------------------------------------------------------------- small helpers


def last(points: list[Point] | None) -> Point | None:
    return points[-1] if points else None


def on_or_before(points: list[Point] | None, iso: str) -> Point | None:
    for p in reversed(points or []):
        if p["date"] <= iso:
            return p
    return None


def pct(start: float, end: float) -> float:
    return (end / start - 1) * 100


def sum_last(points: list[Point] | None, n: int, offset: int = 0) -> float | None:
    if not points or len(points) < n + offset:
        return None
    window = points[len(points) - n - offset : len(points) - offset]
    return sum(p["value"] for p in window)


def sum_after(points: list[Point] | None, after_iso: str) -> float | None:
    if not points:
        return None
    return sum(p["value"] for p in points if p["date"] > after_iso)


def level_lower_is_worse(value: float | None, t: dict[str, float]) -> str:
    if value is None:
        return "sem-dado"
    if value < t["critico"]:
        return "critico"
    if value < t["alerta"]:
        return "alerta"
    return "ok"


def level_higher_is_worse(value: float | None, t: dict[str, float]) -> str:
    if value is None:
        return "sem-dado"
    if value > t["critico"]:
        return "critico"
    if value > t["alerta"]:
        return "alerta"
    return "ok"


def fmt(n: float, digits: int = 1) -> str:
    """pt-BR number: 1.234,5"""
    s = f"{n:,.{digits}f}"
    return s.replace(",", "§").replace(".", ",").replace("§", ".")


def week_start(iso: str) -> str:
    d = date.fromisoformat(iso)
    return (d - timedelta(days=d.weekday())).isoformat()


# ---------------------------------------------------------------- loading


class Loader:
    """Runs source loads under one deadline and one concurrency cap.

    A load still running at the deadline keeps going in the background (shielded),
    so it fills the cache for the next request, and this request uses the last good copy.
    """

    def __init__(self, deadline_s: float, concurrency: int) -> None:
        self.deadline = time.monotonic() + deadline_s
        self.semaphore = asyncio.Semaphore(concurrency)
        self.errors: list[str] = []

    async def load(
        self,
        key: str,
        ttl: float,
        label: str,
        fn: Callable[[], Awaitable[Any]],
        *,
        throttle: bool = False,
    ) -> tuple[Any, bool] | None:
        # Only the BCB hosts throttle bursts; other sources run free so they never wait
        # in a queue behind slow BCB series.
        async def guarded() -> tuple[Any, bool]:
            if not throttle:
                return await cache.get_or_load(key, ttl, fn)
            async with self.semaphore:
                return await cache.get_or_load(key, ttl, fn)

        task = asyncio.ensure_future(guarded())
        # A load that fails after the deadline has no one awaiting it: read its exception
        # so asyncio does not log it as "never retrieved". The cache keeps the last good copy.
        task.add_done_callback(lambda t: t.cancelled() or t.exception())
        remaining = max(0.0, self.deadline - time.monotonic())
        try:
            return await asyncio.wait_for(asyncio.shield(task), timeout=remaining)
        except TimeoutError:
            last_good = cache.last_good(key)
            if last_good is not None:
                return last_good, True
            self.errors.append(f"{label}: fonte lenta, sem cópia anterior")
            return None
        except Exception as exc:  # each source fails alone
            self.errors.append(f"{label}: {exc}")
            return None


def _data(loaded: tuple[Any, bool] | None) -> Any:
    return loaded[0] if loaded else None


def _stale(loaded: tuple[Any, bool] | None) -> bool | None:
    return loaded[1] if loaded else None


# ---------------------------------------------------------------- snapshot


async def build_snapshot() -> dict[str, Any]:
    settings = get_settings()
    loader = Loader(settings.snapshot_deadline_seconds, settings.upstream_concurrency)
    token = settings.dados_de_mercado_token

    def sgs(code: int, days: int, ttl: float, label: str):
        return loader.load(
            f"sgs:{code}:{days}", ttl, label, lambda: sources.fetch_sgs(code, iso_days_ago(days)),
            throttle=True,
        )

    async def no_token() -> None:
        return None

    (
        selic_meta,
        selic_monthly,
        cdi,
        ipca12m,
        ptax,
        reserves,
        fdi,
        portfolio_total,
        portfolio_equity,
        portfolio_debt,
        profits_remitted,
        focus_selic,
        focus_ipca,
        focus_fx,
        fed_funds,
        us10y,
        ewz,
        fx_total,
        fx_commercial,
        fx_financial,
        b3_raw,
    ) = await asyncio.gather(
        sgs(SGS["selic_meta"], 400, HOUR, "Meta Selic (BCB 432)"),
        sgs(SGS["selic_monthly"], 365 * 5 + 31, 12 * HOUR, "Selic mensal (BCB 4189)"),
        sgs(SGS["cdi"], 30, HOUR, "CDI (BCB 4389)"),
        sgs(SGS["ipca_12m"], 365 * 5 + 31, 12 * HOUR, "IPCA 12m (BCB 13522)"),
        sgs(SGS["ptax"], 400, HOUR, "Dólar PTAX (BCB 1)"),
        sgs(SGS["reserves"], 400, 6 * HOUR, "Reservas (BCB 13621)"),
        sgs(SGS["fdi"], 365 * 3 + 62, 12 * HOUR, "IDP (BCB 22885)"),
        sgs(SGS["portfolio_total"], 365 * 3 + 62, 12 * HOUR, "Carteira estrangeira (BCB 22924)"),
        sgs(SGS["portfolio_equity"], 365 * 3 + 62, 12 * HOUR, "Carteira ações (BCB 22927)"),
        sgs(SGS["portfolio_debt"], 365 * 3 + 62, 12 * HOUR, "Carteira títulos (BCB 22939)"),
        sgs(SGS["profits_remitted"], 365 * 2 + 62, 12 * HOUR, "Lucros e dividendos (BCB 22814)"),
        loader.load(
            "focus:Selic", 6 * HOUR, "Focus Selic", lambda: sources.fetch_focus_annual("Selic"),
            throttle=True,
        ),
        loader.load(
            "focus:IPCA", 6 * HOUR, "Focus IPCA", lambda: sources.fetch_focus_annual("IPCA"),
            throttle=True,
        ),
        loader.load(
            "focus:Cambio", 6 * HOUR, "Focus Câmbio", lambda: sources.fetch_focus_annual("Câmbio"),
            throttle=True,
        ),
        loader.load(
            "fred:DFF", 6 * HOUR, "Fed Funds (FRED DFF)",
            lambda: sources.fetch_fred("DFF", iso_days_ago(60)),
        ),
        loader.load(
            "fred:DGS10", 6 * HOUR, "Treasury 10a (FRED DGS10)",
            lambda: sources.fetch_fred("DGS10", iso_days_ago(60)),
        ),
        loader.load(
            "yahoo:EWZ:3mo", HOUR / 2, "EWZ (Yahoo)",
            lambda: sources.fetch_yahoo_chart("EWZ", "3mo"),
        ),
        sgs(SGS["fx_total"], 400, 6 * HOUR, "Fluxo cambial total (BCB 13961)"),
        sgs(SGS["fx_commercial"], 200, 6 * HOUR, "Fluxo cambial comercial (BCB 13967)"),
        sgs(SGS["fx_financial"], 200, 6 * HOUR, "Fluxo cambial financeiro (BCB 13970)"),
        loader.load(
            "dm:investors", 6 * HOUR, "Estrangeiro B3 (Dados de Mercado)",
            lambda: sources.fetch_dados_de_mercado_foreign_flow(token),  # type: ignore[arg-type]
        )
        if token
        else no_token(),
    )

    today = today_iso()
    year = int(today[:4])
    ago30 = iso_days_ago(30)
    ago365 = iso_days_ago(365)
    T = THRESHOLDS

    # ---------------- Juros
    selic_now = last(_data(selic_meta))
    selic_year_ago = on_or_before(_data(selic_meta), ago365)
    cdi_now = last(_data(cdi))
    ipca_pts = _data(ipca12m) or []
    ipca_now = last(ipca_pts)
    ipca_prev = ipca_pts[-2] if len(ipca_pts) > 1 else None
    fed_now = last(_data(fed_funds))
    us10y_now = last(_data(us10y))
    focus_selic_d, focus_ipca_d, focus_fx_d = _data(focus_selic), _data(focus_ipca), _data(focus_fx)
    ipca_focus_next = (focus_ipca_d or {}).get("byYear", {}).get(str(year + 1))

    real_ex_post = (
        pct(1 + ipca_now["value"] / 100, 1 + selic_now["value"] / 100)
        if selic_now and ipca_now
        else None
    )
    real_ex_ante = (
        pct(1 + ipca_focus_next / 100, 1 + selic_now["value"] / 100)
        if selic_now and ipca_focus_next is not None
        else None
    )
    differential = selic_now["value"] - fed_now["value"] if selic_now and fed_now else None

    def val(p: Point | None) -> float | None:
        return p["value"] if p else None

    def ref(p: Point | None) -> str | None:
        return p["date"] if p else None

    juros_indicators = [
        {
            "id": "selic-meta", "label": "Meta Selic", "value": val(selic_now), "unit": "% a.a.",
            "refDate": ref(selic_now), "source": "BCB/SGS 432", "stale": _stale(selic_meta),
            "change": {
                "value": selic_now["value"] - selic_year_ago["value"], "unit": "pp", "label": "12 meses"
            } if selic_now and selic_year_ago else None,
        },
        {
            "id": "cdi", "label": "CDI", "value": val(cdi_now), "unit": "% a.a.",
            "refDate": ref(cdi_now), "source": "BCB/SGS 4389", "stale": _stale(cdi),
        },
        {
            "id": "ipca-12m", "label": "IPCA 12 meses", "frequency": "monthly",
            "value": val(ipca_now), "unit": "%", "refDate": ref(ipca_now),
            "source": "BCB/SGS 13522", "stale": _stale(ipca12m),
            "change": {
                "value": ipca_now["value"] - ipca_prev["value"], "unit": "pp",
                "label": "vs mês anterior",
            } if ipca_now and ipca_prev else None,
        },
        {
            "id": "juro-real-expost", "label": "Juro real ex-post", "frequency": "monthly",
            "value": real_ex_post, "unit": "% a.a.", "refDate": ref(ipca_now),
            "source": "Calculado: Meta Selic ÷ IPCA 12m",
            "note": "Selic atual descontada da inflação dos últimos 12 meses.",
        },
        {
            "id": "juro-real-exante", "label": "Juro real ex-ante", "value": real_ex_ante,
            "unit": "% a.a.", "refDate": (focus_ipca_d or {}).get("surveyDate"),
            "source": "Calculado: Meta Selic ÷ IPCA Focus",
            "note": "Aproximação: Selic atual descontada do IPCA esperado pelo Focus "
            f"para {year + 1}.",
        },
        {
            "id": "focus-selic", "label": f"Focus Selic fim de {year}",
            "value": (focus_selic_d or {}).get("byYear", {}).get(str(year)), "unit": "% a.a.",
            "refDate": (focus_selic_d or {}).get("surveyDate"), "source": "BCB/Focus",
            "stale": _stale(focus_selic),
        },
        {
            "id": "fed-funds", "label": "Fed Funds (EUA)", "value": val(fed_now), "unit": "% a.a.",
            "refDate": ref(fed_now), "source": "FRED DFF", "stale": _stale(fed_funds),
        },
        {
            "id": "us10y", "label": "Treasury 10 anos", "value": val(us10y_now), "unit": "% a.a.",
            "refDate": ref(us10y_now), "source": "FRED DGS10", "stale": _stale(us10y),
        },
        {
            "id": "diferencial", "label": "Diferencial Selic − Fed", "value": differential,
            "unit": "pp", "refDate": ref(selic_now), "source": "Calculado",
            "note": "Prêmio de juros que atrai capital (carry trade). "
            "Quanto menor, menor o colchão.",
        },
    ]

    five_years_ago = iso_days_ago(365 * 5)
    focus_rows = [f for f in (focus_selic_d, focus_ipca_d, focus_fx_d) if f]

    # ---------------- Capital flight
    ptax_pts = _data(ptax)
    ptax_now = last(ptax_pts)
    ptax30 = on_or_before(ptax_pts, ago30)
    ptax365 = on_or_before(ptax_pts, ago365)
    fx30d = pct(ptax30["value"], ptax_now["value"]) if ptax_now and ptax30 else None

    res_pts = _data(reserves)
    res_now = last(res_pts)
    res30 = on_or_before(res_pts, ago30)
    reserves30d = pct(res30["value"], res_now["value"]) if res_now and res30 else None

    port_pts = _data(portfolio_total)
    port_last = last(port_pts)
    portfolio3m = sum_last(port_pts, 3)
    portfolio12m = sum_last(port_pts, 12)
    equity12m = sum_last(_data(portfolio_equity), 12)

    fdi_pts = _data(fdi)
    fdi_last = last(fdi_pts)
    fdi12m = sum_last(fdi_pts, 12)
    fdi_prev12m = sum_last(fdi_pts, 12, 12)
    fdi12m_change = (
        pct(fdi_prev12m, fdi12m)
        if fdi12m is not None and fdi_prev12m is not None and fdi_prev12m > 0
        else None
    )

    profits_pts = _data(profits_remitted)
    profits12m = sum_last(profits_pts, 12)
    profits_last = last(profits_pts)

    ewz_closes = (_data(ewz) or {}).get("closes")
    ewz_now = last(ewz_closes)
    ewz30 = on_or_before(ewz_closes, ago30)
    ewz30d = pct(ewz30["value"], ewz_now["value"]) if ewz_now and ewz30 else None

    fx_total_pts = _data(fx_total)
    fx_last = last(fx_total_pts)
    fx_flow30d = sum_after(fx_total_pts, ago30)
    fx_flow_ytd = sum_after(fx_total_pts, f"{year - 1}-12-31")
    fx_fin30d = sum_after(_data(fx_financial), ago30)
    fx_com30d = sum_after(_data(fx_commercial), ago30)

    if not token:
        b3: dict[str, Any] = {"status": "sem-token", "daily": []}
    elif b3_raw:
        b3 = {"status": "ok", "daily": [p for p in b3_raw[0] if p["date"] >= iso_days_ago(180)]}
    else:
        b3 = {"status": "erro", "daily": []}
    b3_last = last(b3["daily"])
    b3_30d = sum_after(b3["daily"], ago30) if b3["status"] == "ok" else None

    fuga_indicators = [
        {
            "id": "ptax", "label": "Dólar PTAX", "value": val(ptax_now), "unit": "R$",
            "refDate": ref(ptax_now), "source": "BCB/SGS 1", "stale": _stale(ptax),
            "change": {"value": fx30d, "unit": "%", "label": "30 dias"} if fx30d is not None else None,
            "note": f"12 meses: {fmt(pct(ptax365['value'], ptax_now['value']))}%"
            if ptax_now and ptax365 else None,
        },
        {
            "id": "reservas", "label": "Reservas internacionais",
            "value": res_now["value"] / 1000 if res_now else None, "unit": "US$ bi",
            "refDate": ref(res_now), "source": "BCB/SGS 13621", "stale": _stale(reserves),
            "change": {"value": reserves30d, "unit": "%", "label": "30 dias"}
            if reserves30d is not None else None,
        },
        {
            "id": "carteira-mes", "label": "Carteira estrangeira (mês)", "frequency": "monthly",
            "value": val(port_last), "unit": "US$ mi", "refDate": ref(port_last),
            "source": "BCB/SGS 22924", "stale": _stale(portfolio_total),
            "note": "Ações + títulos + fundos comprados por não residentes. Negativo = saída.",
        },
        {
            "id": "carteira-12m", "label": "Carteira estrangeira (12m)", "frequency": "monthly",
            "value": portfolio12m, "unit": "US$ mi", "refDate": ref(port_last),
            "source": "BCB/SGS 22924", "stale": _stale(portfolio_total),
            "note": f"Só ações, 12m: US$ {fmt(equity12m, 0)} mi" if equity12m is not None else None,
        },
        {
            "id": "idp-12m", "label": "Investimento direto (IDP 12m)", "frequency": "monthly",
            "value": fdi12m, "unit": "US$ mi", "refDate": ref(fdi_last),
            "source": "BCB/SGS 22885", "stale": _stale(fdi),
            "change": {"value": fdi12m_change, "unit": "%", "label": "vs 12m anteriores"}
            if fdi12m_change is not None else None,
        },
        {
            "id": "lucros-12m", "label": "Lucros e dividendos remetidos (12m)",
            "frequency": "monthly", "value": profits12m, "unit": "US$ mi",
            "refDate": ref(profits_last), "source": "BCB/SGS 22814",
            "stale": _stale(profits_remitted),
            "note": "Saída de renda de empresas estrangeiras para as matrizes.",
        },
        {
            "id": "ewz", "label": "EWZ (Brasil em NY)", "value": val(ewz_now), "unit": "US$",
            "refDate": ref(ewz_now), "source": "Yahoo Finance", "stale": _stale(ewz),
            "change": {"value": ewz30d, "unit": "%", "label": "30 dias"} if ewz30d is not None else None,
            "note": "ETF de ações brasileiras negociado em dólar. Termômetro do humor estrangeiro.",
        },
        {
            "id": "fluxo-cambial-30d", "label": "Fluxo cambial (30 dias)", "value": fx_flow30d,
            "unit": "US$ mi", "refDate": ref(fx_last), "source": "BCB/SGS 13961",
            "stale": _stale(fx_total),
            "note": f"Comercial US$ {fmt(fx_com30d, 0)} mi; financeiro US$ {fmt(fx_fin30d, 0)} mi. "
            "Negativo = saída de dólares."
            if fx_com30d is not None and fx_fin30d is not None
            else "Câmbio contratado: entradas menos saídas de dólares. Negativo = saída.",
        },
        {
            "id": "fluxo-cambial-ano", "label": f"Fluxo cambial ({year})", "value": fx_flow_ytd,
            "unit": "US$ mi", "refDate": ref(fx_last), "source": "BCB/SGS 13961",
            "stale": _stale(fx_total),
            "note": "Dados das últimas semanas ainda são revisados pelo BC.",
        },
        {
            "id": "b3-estrangeiro-30d", "label": "Estrangeiro na B3 (30 dias)", "value": b3_30d,
            "unit": "R$ mi", "refDate": ref(b3_last), "source": "B3 via Dados de Mercado",
            "stale": _stale(b3_raw),
            "note": "Requer token da API Dados de Mercado (DADOS_DE_MERCADO_TOKEN)."
            if b3["status"] == "sem-token"
            else "Compras menos vendas de não residentes na bolsa.",
        },
    ]

    def money(prefix: str, v: float) -> str:
        return f"{prefix} {fmt(v, 0)}"

    signals = [
        {
            "id": "carteira", "label": "Fluxo de carteira (3 meses)",
            "level": level_lower_is_worse(portfolio3m, T["portfolio3m"]),
            "detail": f"{money('US$', portfolio3m)} mi" if portfolio3m is not None else "sem dado",
            "rule": f"Alerta se < US$ {T['portfolio3m']['alerta']} mi; "
            f"crítico se < {money('US$', T['portfolio3m']['critico'])} mi",
        },
        {
            "id": "cambio", "label": "Dólar em 30 dias",
            "level": level_higher_is_worse(fx30d, T["fx30d"]),
            "detail": f"{'+' if fx30d > 0 else ''}{fmt(fx30d)}%" if fx30d is not None else "sem dado",
            "rule": f"Alerta se subir > {T['fx30d']['alerta']}%; crítico se > {T['fx30d']['critico']}%",
        },
        {
            "id": "reservas", "label": "Reservas em 30 dias",
            "level": level_lower_is_worse(reserves30d, T["reserves30d"]),
            "detail": f"{fmt(reserves30d)}%" if reserves30d is not None else "sem dado",
            "rule": f"Alerta se cair > {-T['reserves30d']['alerta']}%; "
            f"crítico se > {-T['reserves30d']['critico']}%",
        },
        {
            "id": "idp", "label": "IDP 12m vs 12m anteriores",
            "level": level_lower_is_worse(fdi12m_change, T["fdi12m"]),
            "detail": f"{fmt(fdi12m_change)}%" if fdi12m_change is not None else "sem dado",
            "rule": f"Alerta se cair > {-T['fdi12m']['alerta']}%; crítico se > {-T['fdi12m']['critico']}%",
        },
        {
            "id": "diferencial", "label": "Diferencial Selic − Fed",
            "level": level_lower_is_worse(differential, T["rate_differential"]),
            "detail": f"{fmt(differential, 2)} pp" if differential is not None else "sem dado",
            "rule": f"Alerta se < {T['rate_differential']['alerta']} pp; "
            f"crítico se < {T['rate_differential']['critico']} pp",
        },
        {
            "id": "ewz", "label": "EWZ em 30 dias",
            "level": level_lower_is_worse(ewz30d, T["ewz30d"]),
            "detail": f"{fmt(ewz30d)}%" if ewz30d is not None else "sem dado",
            "rule": f"Alerta se cair > {-T['ewz30d']['alerta']}%; crítico se > {-T['ewz30d']['critico']}%",
        },
        {
            "id": "fluxo-cambial", "label": "Fluxo cambial (30 dias)",
            "level": level_lower_is_worse(fx_flow30d, T["fx_flow30d"]),
            "detail": f"{money('US$', fx_flow30d)} mi" if fx_flow30d is not None else "sem dado",
            "rule": f"Alerta se < {money('US$', T['fx_flow30d']['alerta'])} mi; "
            f"crítico se < {money('US$', T['fx_flow30d']['critico'])} mi",
        },
        {
            "id": "b3-estrangeiro", "label": "Estrangeiro na B3 (30 dias)",
            "level": level_lower_is_worse(b3_30d, T["b3_foreign30d"]),
            "detail": "requer token"
            if b3["status"] == "sem-token"
            else (f"{money('R$', b3_30d)} mi" if b3_30d is not None else "sem dado"),
            "rule": f"Alerta se < R$ {T['b3_foreign30d']['alerta']} mi; "
            f"crítico se < {money('R$', T['b3_foreign30d']['critico'])} mi",
        },
    ]

    # Portfolio breakdown. "outros" (mostly fund shares) is unknown when a component is
    # missing, rather than silently absorbing it.
    equity_by_date = {p["date"]: p["value"] for p in _data(portfolio_equity) or []}
    debt_by_date = {p["date"]: p["value"] for p in _data(portfolio_debt) or []}
    portfolio_flows = []
    for p in (port_pts or [])[-24:]:
        acoes = equity_by_date.get(p["date"])
        titulos = debt_by_date.get(p["date"])
        outros = p["value"] - acoes - titulos if acoes is not None and titulos is not None else None
        portfolio_flows.append(
            {"date": p["date"], "acoes": acoes, "titulos": titulos, "outros": outros,
             "total": p["value"]}
        )

    # Weekly sums read better than ~90 noisy daily bars, and match how the BC reports.
    commercial_by_date = {p["date"]: p["value"] for p in _data(fx_commercial) or []}
    financial_by_date = {p["date"]: p["value"] for p in _data(fx_financial) or []}
    weeks: dict[str, dict[str, Any]] = {}
    for p in fx_total_pts or []:
        key = week_start(p["date"])
        row = weeks.setdefault(
            key, {"week": key, "comercial": 0.0, "financeiro": 0.0, "total": 0.0, "partial": False}
        )
        row["total"] += p["value"]
        row["comercial"] += commercial_by_date.get(p["date"], 0.0)
        row["financeiro"] += financial_by_date.get(p["date"], 0.0)
    fx_weekly = sorted(weeks.values(), key=lambda w: w["week"])[-26:]
    if fx_last and fx_weekly:
        # The newest week is incomplete unless its Friday is already in the data.
        fx_weekly[-1]["partial"] = weekday(fx_last["date"]) != 4

    return {
        "generatedAt": datetime.now(UTC).isoformat(),
        "juros": {
            "indicators": juros_indicators,
            "selicHistory": [p for p in _data(selic_monthly) or [] if p["date"] >= five_years_ago],
            "ipcaHistory": [p for p in ipca_pts if p["date"] >= five_years_ago],
            "focus": focus_rows,
        },
        "fuga": {
            "indicators": fuga_indicators,
            "signals": signals,
            "portfolioFlows": portfolio_flows,
            "fdiMonthly": (fdi_pts or [])[-24:],
            "usdbrl": [p for p in ptax_pts or [] if p["date"] >= ago365],
            "reserves": [p for p in res_pts or [] if p["date"] >= ago365],
            "fxFlowWeekly": fx_weekly,
            "b3Foreign": b3,
        },
        "errors": loader.errors,
    }


SNAPSHOT_TTL = 300  # the whole snapshot is reused for 5 minutes


async def get_snapshot() -> dict[str, Any]:
    """Cached snapshot. Concurrent callers share one build (single-flight)."""
    data, _ = await cache.get_or_load("snapshot:brasil", SNAPSHOT_TTL, build_snapshot)
    return data
