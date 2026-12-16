// Relative Market Index: how an index performed against a benchmark over a period.
// RMI = (index / index at start) / (benchmark / benchmark at start) x 100, so 100 means
// "same as the benchmark", 105 means 5% better. Shape of GET /api/history in
// backend/app/markets.py (get_history).

export type RmiRange = "1D" | "1W" | "1M" | "3M" | "YTD" | "1Y";

export type HistoryPoint = { t: string; v: number };

export type History = {
  id: string;
  symbol: string;
  range: RmiRange;
  intraday: boolean;
  stale: boolean;
  points: HistoryPoint[];
};

export type RmiPoint = { t: string; security: number; benchmark: number; rmi: number };

export type RmiStats = {
  rmiEnd: number;
  securityReturn: number;
  benchmarkReturn: number;
  // Pearson correlation of period-to-period returns; null with too few pairs.
  correlation: number | null;
  // Annualized volatility of daily returns (%); only for daily ranges with enough points.
  securityVol: number | null;
  benchmarkVol: number | null;
};

// Markets trade on different days and hours: each index point is paired with the last
// benchmark price at or before it (ISO strings of one format compare correctly as text).
export function computeRmi(security: HistoryPoint[], benchmark: HistoryPoint[]): RmiPoint[] {
  const out: RmiPoint[] = [];
  let j = -1;
  for (const p of security) {
    while (j + 1 < benchmark.length && benchmark[j + 1].t <= p.t) j++;
    if (j < 0) continue;
    out.push({ t: p.t, security: p.v, benchmark: benchmark[j].v, rmi: 0 });
  }
  if (!out.length) return out;
  const s0 = out[0].security;
  const b0 = out[0].benchmark;
  for (const p of out) p.rmi = (p.security / s0 / (p.benchmark / b0)) * 100;
  return out;
}

const returns = (values: number[]) => values.slice(1).map((v, i) => v / values[i] - 1);

function stdev(xs: number[]) {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (xs.length - 1));
}

function pearson(a: number[], b: number[]) {
  const ma = a.reduce((x, y) => x + y, 0) / a.length;
  const mb = b.reduce((x, y) => x + y, 0) / b.length;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : null;
}

const MIN_PAIRS = 10;

export function rmiStats(series: RmiPoint[], intraday: boolean): RmiStats | null {
  if (series.length < 2) return null;
  const first = series[0];
  const last = series[series.length - 1];
  const rs = returns(series.map((p) => p.security));
  const rb = returns(series.map((p) => p.benchmark));
  const enough = rs.length >= MIN_PAIRS;
  return {
    rmiEnd: last.rmi,
    securityReturn: (last.security / first.security - 1) * 100,
    benchmarkReturn: (last.benchmark / first.benchmark - 1) * 100,
    correlation: enough ? pearson(rs, rb) : null,
    securityVol: enough && !intraday ? stdev(rs) * Math.sqrt(252) * 100 : null,
    benchmarkVol: enough && !intraday ? stdev(rb) * Math.sqrt(252) * 100 : null,
  };
}
