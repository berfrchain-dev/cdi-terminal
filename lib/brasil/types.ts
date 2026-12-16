// Shared shapes for the Brazil module (server routes and client views).
// Dates are ISO "YYYY-MM-DD" strings throughout.

export type Point = { date: string; value: number };

export type Unit = "% a.a." | "%" | "pp" | "US$ mi" | "US$ bi" | "R$ mi" | "R$" | "US$" | "pts";

export type Indicator = {
  id: string;
  label: string;
  value: number | null;
  unit: Unit;
  // Date the number refers to. Monthly balance-of-payments data lags about a month.
  refDate: string | null;
  // Monthly series carry day 01 in refDate; the UI shows them as "set/2026".
  frequency?: "monthly";
  source: string;
  change?: { value: number; unit: Unit; label: string } | null;
  // Served from the last good copy because the upstream source failed right now.
  stale?: boolean;
  note?: string;
};

export type SignalLevel = "ok" | "alerta" | "critico" | "sem-dado";

export type Signal = {
  id: string;
  label: string;
  level: SignalLevel;
  detail: string;
  rule: string;
};

export type FocusRow = {
  indicator: string;
  surveyDate: string;
  byYear: Record<string, number>;
};

export type PortfolioFlowRow = {
  date: string;
  // null when that breakdown series failed to load; total is always present.
  acoes: number | null;
  titulos: number | null;
  outros: number | null;
  total: number;
};

// Contracted FX flow summed per week (week starts Monday), US$ mi. Positive = inflow.
export type FxFlowWeek = {
  week: string;
  comercial: number;
  financeiro: number;
  total: number;
  partial: boolean;
};

export type B3ForeignFlow = {
  // "sem-token": optional Dados de Mercado token not configured.
  status: "ok" | "sem-token" | "erro";
  daily: Point[];
};

export type BrasilSnapshot = {
  generatedAt: string;
  juros: {
    indicators: Indicator[];
    selicHistory: Point[];
    ipcaHistory: Point[];
    focus: FocusRow[];
  };
  fuga: {
    indicators: Indicator[];
    signals: Signal[];
    portfolioFlows: PortfolioFlowRow[];
    fdiMonthly: Point[];
    usdbrl: Point[];
    reserves: Point[];
    fxFlowWeekly: FxFlowWeek[];
    b3Foreign: B3ForeignFlow;
  };
  // Human-readable list of sources that failed and had no cached fallback.
  errors: string[];
};
