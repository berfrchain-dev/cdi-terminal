from conftest import HEADERS, PASSWORD

from app import markets, sources


def sign_in(client, ip, email):
    res = client.post(
        "/api/auth/login",
        json={"email": email, "password": PASSWORD},
        headers={**HEADERS, "X-Forwarded-For": ip},
    )
    assert res.status_code == 200


def test_health_is_public_and_has_security_headers(client):
    res = client.get("/health")
    assert res.status_code == 200 and res.json()["status"] == "ok"
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["referrer-policy"] == "no-referrer"


def test_data_routes_require_a_session(client):
    for path in ("/api/brasil", "/api/market-data", "/api/news", "/api/history?id=DAX"):
        assert client.get(path).status_code == 401


def test_news_validates_query_and_serves_items(client, ip, user_email, monkeypatch):
    async def fake_news(query):
        return [{"title": "Copom", "url": "https://example.com/a", "source": "X", "publishedAt": None}]

    monkeypatch.setattr(sources, "fetch_news", fake_news)
    sign_in(client, ip, user_email)
    assert client.get("/api/news", params={"q": "<script>"}).status_code == 422
    assert client.get("/api/news", params={"q": "a" * 200}).status_code == 422
    res = client.get("/api/news", params={"q": "Selic Copom"})
    assert res.status_code == 200
    assert res.json()["items"][0]["title"] == "Copom"
    assert res.headers["cache-control"].startswith("private")


def test_cors_rejects_unknown_origins(client):
    res = client.options(
        "/api/brasil",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"},
    )
    assert "access-control-allow-origin" not in res.headers


def test_history_only_serves_known_indices_and_ranges(client, ip, user_email, monkeypatch):
    calls = []

    async def fake_chart(symbol, range_="1y", interval="1d"):
        calls.append((symbol, range_, interval))
        return {
            "closes": [
                {"date": "2026-10-23", "time": "2026-10-23T20:00:00+00:00", "value": 100.0},
                {"date": "2026-10-26", "time": "2026-10-26T20:00:00+00:00", "value": 101.5},
            ]
        }

    monkeypatch.setattr(sources, "fetch_yahoo_chart", fake_chart)
    sign_in(client, ip, user_email)
    assert client.get("/api/history", params={"id": "NOT AN INDEX"}).status_code == 404
    assert client.get("/api/history", params={"id": "DAX", "range": "10Y"}).status_code == 422
    res = client.get("/api/history", params={"id": "DAX", "range": "3M"})
    assert res.status_code == 200
    body = res.json()
    assert body["symbol"] == markets.SYMBOLS["DAX"] and body["intraday"] is False
    assert body["points"] == [{"t": "2026-10-23", "v": 100.0}, {"t": "2026-10-26", "v": 101.5}]
    assert calls == [(markets.SYMBOLS["DAX"], "3mo", "1d")]
    intraday = client.get("/api/history", params={"id": "DAX", "range": "1D"}).json()
    assert intraday["intraday"] is True and intraday["points"][0]["t"].startswith("2026-10-23T")
