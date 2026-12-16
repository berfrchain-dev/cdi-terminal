"""Upstream data sources. Every function returns plain data or raises UpstreamError.

Free and keyless: BCB SGS and Olinda (Focus), FRED CSV, Yahoo Finance chart, Google News RSS.
Optional and paid: Dados de Mercado (B3 foreign flow, needs a token).
Points are {"date": "YYYY-MM-DD", "value": float}, sorted oldest first.
"""

from __future__ import annotations

import math
import re
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from html import unescape
from typing import Any
from urllib.parse import quote, urlencode

import httpx

from .core import BROWSER_UA, UpstreamError, bcb_to_iso, fetch_with_retry, iso_to_bcb, today_iso

Point = dict[str, Any]

# ---------------------------------------------------------------- BCB SGS


def parse_sgs(body: Any, code: int, today: str) -> list[Point]:
    if not isinstance(body, list):
        raise UpstreamError(f"SGS {code}: unexpected body")
    points: list[Point] = []
    for row in body:
        try:
            value = float(row["valor"])
            iso = bcb_to_iso(row["data"])
        except (KeyError, ValueError, TypeError):
            continue
        # Meta Selic (432) is published ahead for future days; never show future dates.
        if math.isfinite(value) and iso <= today:
            points.append({"date": iso, "value": value})
    points.sort(key=lambda p: p["date"])
    return points


async def fetch_sgs(code: int, from_iso: str) -> list[Point]:
    today = today_iso()
    url = f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados"
    params = {
        "formato": "json",
        "dataInicial": iso_to_bcb(from_iso),
        "dataFinal": iso_to_bcb(today),
    }
    return await fetch_with_retry(url, lambda r: parse_sgs(r.json(), code, today), params=params)


# ---------------------------------------------------------------- BCB Focus (Olinda)


def parse_focus(body: Any, indicator: str) -> dict[str, Any]:
    rows = body.get("value") if isinstance(body, dict) else None
    if not rows:
        raise UpstreamError(f"Focus {indicator}: empty")
    survey_date = rows[0]["Data"]
    by_year = {r["DataReferencia"]: r["Mediana"] for r in rows if r["Data"] == survey_date}
    return {"indicator": indicator, "surveyDate": survey_date, "byYear": by_year}


async def fetch_focus_annual(indicator: str) -> dict[str, Any]:
    # Indicator names are a fixed allowlist in the service, never user input.
    url = (
        "https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/"
        "ExpectativasMercadoAnuais"
    )
    params = {
        "$top": "12",
        "$filter": f"Indicador eq '{indicator}' and baseCalculo eq 0",
        "$orderby": "Data desc",
        "$format": "json",
        "$select": "Data,DataReferencia,Mediana",
    }
    # OData rejects "+" for spaces (what httpx sends for params); encode spaces as %20.
    full_url = f"{url}?{urlencode(params, quote_via=quote)}"
    return await fetch_with_retry(full_url, lambda r: parse_focus(r.json(), indicator))


# ---------------------------------------------------------------- FRED (CSV, no key)


def parse_fred_csv(text: str, series_id: str) -> list[Point]:
    if not (text.startswith("observation_date") or text.startswith("DATE")):
        raise UpstreamError(f"FRED {series_id}: not CSV (bot check?)")
    points: list[Point] = []
    for line in text.strip().splitlines()[1:]:
        parts = line.split(",")
        if len(parts) < 2:
            continue
        try:
            value = float(parts[1])  # missing days come as "." or empty
        except ValueError:
            continue
        points.append({"date": parts[0], "value": value})
    return points


async def fetch_fred(series_id: str, from_iso: str) -> list[Point]:
    return await fetch_with_retry(
        "https://fred.stlouisfed.org/graph/fredgraph.csv",
        lambda r: parse_fred_csv(r.text, series_id),
        params={"id": series_id, "cosd": from_iso},
        # FRED resets connections from a Python client claiming to be a browser, and from
        # cloud IPs it stalls our custom "GiTerminal/1.0" agent until timeout. The stock
        # httpx agent is served in under a second from both (checked from Fly.io gru).
        headers={"User-Agent": f"python-httpx/{httpx.__version__}"},
        timeout=15.0,
    )


# ---------------------------------------------------------------- Yahoo Finance chart


def parse_yahoo(body: Any, symbol: str) -> dict[str, Any]:
    result = (body.get("chart", {}).get("result") or [None])[0]
    if not result or not result.get("timestamp"):
        raise UpstreamError(f"Yahoo {symbol}: no data")
    quote_ = (result.get("indicators", {}).get("quote") or [{}])[0]
    closes_raw = quote_.get("close") or []
    volumes_raw = quote_.get("volume") or []
    closes: list[Point] = []
    volumes: list[float] = []
    for i, ts in enumerate(result["timestamp"]):
        close = closes_raw[i] if i < len(closes_raw) else None
        if close is None:
            continue
        moment = datetime.fromtimestamp(ts, UTC)
        closes.append(
            {"date": moment.date().isoformat(), "time": moment.isoformat(), "value": float(close)}
        )
        vol = volumes_raw[i] if i < len(volumes_raw) else None
        volumes.append(float(vol or 0))
    if not closes:
        raise UpstreamError(f"Yahoo {symbol}: no closes")
    meta = result.get("meta", {})
    market_time = meta.get("regularMarketTime")
    return {
        "symbol": symbol,
        "currency": meta.get("currency"),
        "price": float(meta.get("regularMarketPrice") or closes[-1]["value"]),
        "marketTime": datetime.fromtimestamp(market_time, UTC).isoformat() if market_time else None,
        "closes": closes,
        "volumes": volumes,
    }


async def fetch_yahoo_chart(symbol: str, range_: str = "1y", interval: str = "1d") -> dict[str, Any]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{quote(symbol, safe='')}"
    return await fetch_with_retry(
        url,
        lambda r: parse_yahoo(r.json(), symbol),
        params={"range": range_, "interval": interval},
        headers={"User-Agent": BROWSER_UA},
        attempts=2,
        timeout=15.0,
    )


# ---------------------------------------------------------------- Dados de Mercado (token)


def parse_investors(body: Any) -> list[Point]:
    if not isinstance(body, list):
        raise UpstreamError("Dados de Mercado: unexpected body")
    points: list[Point] = []
    for row in body:
        if not isinstance(row, dict):
            continue
        value, day = row.get("foreigners"), row.get("date")
        if not isinstance(value, (int, float)) or not isinstance(day, str):
            continue
        iso = bcb_to_iso(day) if "/" in day else day[:10]
        points.append({"date": iso, "value": float(value)})
    points.sort(key=lambda p: p["date"])
    return points


async def fetch_dados_de_mercado_foreign_flow(token: str) -> list[Point]:
    """Daily net flow of foreign investors on B3 (R$ mi). No public free tier: token on request."""
    return await fetch_with_retry(
        "https://api.dadosdemercado.com.br/v1/investors",
        lambda r: parse_investors(r.json()),
        headers={"Authorization": f"Bearer {token}"},
        attempts=2,
        timeout=20.0,
    )


# ---------------------------------------------------------------- Google News RSS

_ITEM = re.compile(r"<item>(.*?)</item>", re.S)


def _tag(xml: str, name: str) -> str:
    m = re.search(rf"<{name}[^>]*>(.*?)</{name}>", xml, re.S)
    if not m:
        return ""
    raw = re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", m.group(1), flags=re.S)
    return unescape(raw.strip())


def parse_news_rss(xml: str) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for block in _ITEM.findall(xml)[:30]:
        source = _tag(block, "source")
        title = _tag(block, "title")
        # Titles come as "Headline - Source"; drop the duplicated suffix.
        if source and title.endswith(f" - {source}"):
            title = title[: -len(source) - 3]
        pub = _tag(block, "pubDate")
        try:
            published = parsedate_to_datetime(pub).astimezone(UTC).isoformat() if pub else None
        except (TypeError, ValueError):
            published = None
        link = _tag(block, "link")
        # Only ever hand http(s) links to the browser (no javascript: URLs from a feed).
        if not link.startswith(("https://", "http://")):
            continue
        items.append({"title": title, "url": link, "source": source, "publishedAt": published})
    return items


async def fetch_news(query: str) -> list[dict[str, Any]]:
    """Google News RSS, Brazilian edition. Free, but its terms allow personal,
    non-commercial use only. Swap the feed if this becomes a commercial product."""
    return await fetch_with_retry(
        "https://news.google.com/rss/search",
        lambda r: parse_news_rss(r.text),
        params={"q": f"{query} when:7d", "hl": "pt-BR", "gl": "BR", "ceid": "BR:pt-419"},
        headers={"User-Agent": "Mozilla/5.0"},
        attempts=2,
        timeout=15.0,
    )


# ---------------------------------------------------------------- B3: DI1 futures (fixed-rate curve)

# Futures month codes; a DI1 contract matures on the first business day of its month.
MONTH_CODES = {"F": 1, "G": 2, "H": 3, "J": 4, "K": 5, "M": 6, "N": 7, "Q": 8, "U": 9, "V": 10, "X": 11, "Z": 12}
_DI_TICKER = re.compile(r"^DI1([FGHJKMNQUVXZ])(\d{2})$")


def parse_di_csv(text: str) -> list[dict[str, Any]]:
    """Settlement rates of DI1 contracts from B3's ConsolidatedTradesDerivatives export."""
    lines = [line for line in text.splitlines() if ";" in line]
    if not lines:
        return []
    header = [h.strip().lstrip("﻿") for h in lines[0].split(";")]
    try:
        i_ticker = header.index("Ticker symbol")
        i_rate = header.index("Adjusted quote tax")
    except ValueError as exc:
        raise UpstreamError("B3 DI: unexpected header") from exc
    contracts = []
    for line in lines[1:]:
        cols = line.split(";")
        m = _DI_TICKER.match(cols[i_ticker].strip()) if len(cols) > i_rate else None
        if not m:
            continue
        try:
            rate = float(cols[i_rate].replace(",", ""))
        except ValueError:
            continue
        year = 2000 + int(m.group(2))
        month = MONTH_CODES[m.group(1)]
        contracts.append(
            {"ticker": cols[i_ticker].strip(), "maturity": f"{year:04d}-{month:02d}-01", "rate": rate}
        )
    contracts.sort(key=lambda c: c["maturity"])
    return contracts


async def fetch_di_curve(day_iso: str) -> list[dict[str, Any]]:
    """DI1 settlement curve for one trading day. Empty list on weekends and holidays."""
    return await fetch_with_retry(
        "https://arquivos.b3.com.br/bdi/table/export/csv",
        lambda r: parse_di_csv(r.text),
        method="POST",
        params={"lang": "en-us"},
        json={
            "Name": "ConsolidatedTradesDerivatives",
            "Date": day_iso,
            "FinalDate": day_iso,
            "ClientId": "",
            "Filters": {},
        },
        headers={"User-Agent": BROWSER_UA},
        attempts=2,
        timeout=30.0,
    )


# ---------------------------------------------------------------- calendars and consensus


async def fetch_us_calendar() -> list[dict[str, Any]]:
    """This week's high-impact US releases with consensus (ForexFactory public JSON)."""

    def parse(r: Any) -> list[dict[str, Any]]:
        body = r.json()
        if not isinstance(body, list):
            raise UpstreamError("calendar: unexpected body")
        return [
            {
                "title": e.get("title", ""),
                "date": e.get("date"),
                "forecast": e.get("forecast") or None,
                "previous": e.get("previous") or None,
            }
            for e in body
            if e.get("country") == "USD" and e.get("impact") == "High"
        ]

    return await fetch_with_retry(
        "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
        parse,
        headers={"User-Agent": BROWSER_UA},
        attempts=2,
        timeout=15.0,
    )


# IBGE releases that move Brazilian rates and the currency.
_IBGE_KEY = re.compile(r"IPCA|PIB|PNAD Cont|Industrial Mensal: Produ|Comércio|Serviços", re.I)


async def fetch_ibge_calendar(from_iso: str, to_iso: str) -> list[dict[str, Any]]:
    def mdy(iso: str) -> str:
        y, m, d = iso.split("-")
        return f"{m}-{d}-{y}"

    def parse(r: Any) -> list[dict[str, Any]]:
        body = r.json()
        items = body.get("items", body) if isinstance(body, dict) else body
        out = []
        for e in items or []:
            title = e.get("titulo") or e.get("nome_produto") or ""
            when = e.get("data_divulgacao") or ""
            if not _IBGE_KEY.search(title) or not when:
                continue
            day, _, hour = when.partition(" ")
            out.append({"title": title, "date": f"{bcb_to_iso(day)}T{hour[:5] or '09:00'}:00-03:00"})
        return out

    return await fetch_with_retry(
        "https://servicodados.ibge.gov.br/api/v3/calendario/",
        parse,
        params={"de": mdy(from_iso), "ate": mdy(to_iso), "qtd": 100},
        attempts=2,
        timeout=15.0,
    )


async def fetch_focus_copom() -> dict[str, Any]:
    """Focus median Selic for the next Copom meeting (earliest meeting in the latest survey)."""
    url = (
        "https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/"
        "ExpectativasMercadoSelic"
    )
    params = {
        "$top": "40",
        "$filter": "baseCalculo eq 0",
        "$orderby": "Data desc",
        "$format": "json",
        "$select": "Data,Reuniao,Mediana",
    }

    def parse(r: Any) -> dict[str, Any]:
        rows = r.json().get("value") or []
        if not rows:
            raise UpstreamError("Focus Copom: empty")
        survey = rows[0]["Data"]
        latest = [x for x in rows if x["Data"] == survey]

        def order(x: dict[str, Any]) -> tuple[int, int]:
            n, _, y = x["Reuniao"].lstrip("R").partition("/")
            return int(y), int(n)

        nxt = min(latest, key=order)
        return {"meeting": nxt["Reuniao"], "median": nxt["Mediana"], "surveyDate": survey}

    return await fetch_with_retry(
        f"{url}?{urlencode(params, quote_via=quote)}", parse, attempts=2, timeout=20.0
    )
