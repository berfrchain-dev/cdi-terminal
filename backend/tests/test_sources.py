from app import brasil, sources


def test_sgs_drops_future_dates_and_sorts():
    body = [
        {"data": "04/11/2026", "valor": "13.75"},  # Meta Selic is published ahead
        {"data": "02/10/2026", "valor": "14.00"},
        {"data": "01/10/2026", "valor": "x"},  # garbage row
        {"data": "01/09/2026", "valor": "14.25"},
    ]
    points = sources.parse_sgs(body, 432, today="2026-10-26")
    assert [p["date"] for p in points] == ["2026-09-01", "2026-10-02"]


def test_fred_csv_skips_missing_days():
    text = "observation_date,DFF\n2026-10-20,3.88\n2026-10-21,.\n2026-10-22,\n2026-10-23,3.87\n"
    assert [p["value"] for p in sources.parse_fred_csv(text, "DFF")] == [3.88, 3.87]


def test_fred_bot_page_is_an_error():
    try:
        sources.parse_fred_csv("<html>challenge</html>", "DFF")
    except sources.UpstreamError:
        return
    raise AssertionError("HTML must not parse as data")


def test_focus_keeps_latest_survey_only():
    body = {
        "value": [
            {"Data": "2026-10-23", "DataReferencia": "2026", "Mediana": 13.25},
            {"Data": "2026-10-23", "DataReferencia": "2027", "Mediana": 11.75},
            {"Data": "2026-10-16", "DataReferencia": "2026", "Mediana": 13.5},
        ]
    }
    row = sources.parse_focus(body, "Selic")
    assert row == {
        "indicator": "Selic",
        "surveyDate": "2026-10-23",
        "byYear": {"2026": 13.25, "2027": 11.75},
    }


def test_news_rss_drops_non_http_links_and_source_suffix():
    xml = (
        "<rss><item><title>Dólar sobe - Valor</title><link>https://n.com/1</link>"
        "<pubDate>Mon, 26 Oct 2026 10:00:00 GMT</pubDate><source url='x'>Valor</source></item>"
        "<item><title>Mal</title><link>javascript:alert(1)</link><source>Y</source></item></rss>"
    )
    items = sources.parse_news_rss(xml)
    assert len(items) == 1
    assert items[0]["title"] == "Dólar sobe" and items[0]["url"] == "https://n.com/1"


def test_signal_levels_and_pt_br_format():
    t = {"alerta": 0, "critico": -5000}
    assert brasil.level_lower_is_worse(None, t) == "sem-dado"
    assert brasil.level_lower_is_worse(10, t) == "ok"
    assert brasil.level_lower_is_worse(-10, t) == "alerta"
    assert brasil.level_lower_is_worse(-6000, t) == "critico"
    assert brasil.level_higher_is_worse(8, {"alerta": 3, "critico": 7}) == "critico"
    assert brasil.fmt(-4860.2, 0) == "-4.860"
    assert brasil.fmt(1234.56, 1) == "1.234,6"
    assert brasil.week_start("2026-10-16") == "2026-10-12"
