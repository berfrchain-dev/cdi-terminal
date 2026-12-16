"""Response models. They mirror lib/brasil/types.ts in the Next.js app: change both together."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Unit = Literal["% a.a.", "%", "pp", "US$ mi", "US$ bi", "R$ mi", "R$", "US$", "pts"]
SignalLevel = Literal["ok", "alerta", "critico", "sem-dado"]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Point(Model):
    date: str
    value: float


class Change(Model):
    value: float
    unit: Unit
    label: str


class Indicator(Model):
    id: str
    label: str
    value: float | None
    unit: Unit
    refDate: str | None
    source: str
    frequency: Literal["monthly"] | None = None
    change: Change | None = None
    stale: bool | None = None
    note: str | None = None


class Signal(Model):
    id: str
    label: str
    level: SignalLevel
    detail: str
    rule: str


class FocusRow(Model):
    indicator: str
    surveyDate: str
    byYear: dict[str, float]


class PortfolioFlowRow(Model):
    date: str
    acoes: float | None
    titulos: float | None
    outros: float | None
    total: float


class FxFlowWeek(Model):
    week: str
    comercial: float
    financeiro: float
    total: float
    partial: bool


class B3ForeignFlow(Model):
    status: Literal["ok", "sem-token", "erro"]
    daily: list[Point]


class Juros(Model):
    indicators: list[Indicator]
    selicHistory: list[Point]
    ipcaHistory: list[Point]
    focus: list[FocusRow]


class Fuga(Model):
    indicators: list[Indicator]
    signals: list[Signal]
    portfolioFlows: list[PortfolioFlowRow]
    fdiMonthly: list[Point]
    usdbrl: list[Point]
    reserves: list[Point]
    fxFlowWeekly: list[FxFlowWeek]
    b3Foreign: B3ForeignFlow


class BrasilSnapshot(Model):
    generatedAt: str
    juros: Juros
    fuga: Fuga
    errors: list[str] = Field(description="Sources that failed and had no cached copy.")


class NewsItem(Model):
    title: str
    url: str
    source: str
    publishedAt: str | None


class NewsResponse(Model):
    items: list[NewsItem]
    stale: bool = False
    error: str | None = None


class Health(Model):
    status: Literal["ok"]
    version: str
    uptimeSeconds: float
    cache: dict[str, int]
    lastWarm: str | None
    lastWarmErrors: list[str]
