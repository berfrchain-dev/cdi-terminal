// Shape of GET /api/painel (backend/app/painel.py). Change both together.

export type Tone = "positive" | "negative" | "neutral";

export type BriefLine = { topic: string; text: string; tone: Tone };

export type StripItem = {
  id: string;
  label: string;
  symbol: string;
  unit: "pts" | "R$";
  note: string | null;
  value: number | null;
  d1?: number | null;
  m1?: number | null;
  ytd?: number | null;
  hi52?: number;
  lo52?: number;
  // Today's move in standard deviations of the last year's daily moves.
  z?: number | null;
  spark?: number[];
  asOf?: string | null;
};

export type RateAnchor = {
  ticker: string;
  label: string;
  rate: number;
  d1bp: number | null;
  w1bp: number | null;
  m1bp: number | null;
};

export type CurvePoint = { maturity: string; rate: number };

export type DiCurve = {
  asOf: string;
  vertices: Array<CurvePoint & { ticker: string; years: number; label: string }>;
  w1: { asOf: string; points: CurvePoint[] } | null;
  m1: { asOf: string; points: CurvePoint[] } | null;
  short: RateAnchor | null;
  long: RateAnchor | null;
};

export type UsRate = {
  label: string;
  rate: number;
  asOf: string;
  d1bp: number | null;
  m1bp: number | null;
};

export type Rates = {
  selic: { rate: number | null; asOf: string | null };
  cdi: { rate: number | null; asOf: string | null };
  copom: { meeting: string; median: number; surveyDate: string; date: string | null } | null;
  di: DiCurve | null;
  us: UsRate[];
  differential: number | null;
};

export type Flow = {
  asOf: string;
  ytd: number;
  ytdPrev: number;
  year: number;
  weekly: Array<{ week: string; total: number }>;
};

export type AgendaItem = {
  country: "EUA" | "Brasil";
  title: string;
  date: string;
  consensus: string | null;
  previous: string | null;
};

export type Painel = {
  generatedAt: string;
  delayNote: string;
  brief: BriefLine[];
  strip: StripItem[];
  rates: Rates;
  flow: Flow | null;
  agenda: AgendaItem[];
};
