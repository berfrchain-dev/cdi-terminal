"use client";

import type { RmiPoint, RmiRange, RmiStats } from "@/lib/rmi";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  type TooltipProps,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "../lib/theme-config";
import { formatNumber } from "./brasil-widgets";

export const RMI_RANGES: RmiRange[] = ["1D", "1W", "1M", "3M", "YTD", "1Y"];
export const RANGE_LABEL: Record<RmiRange, string> = {
  "1D": "1 dia",
  "1W": "1 semana",
  "1M": "1 mês",
  "3M": "3 meses",
  YTD: "no ano",
  "1Y": "12 meses",
};

// Intraday points are full ISO timestamps (UTC); daily points are YYYY-MM-DD.
export function formatRmiTime(t: string, intraday: boolean, range: RmiRange, long = false) {
  if (!intraday) {
    const [y, m, d] = t.split("-");
    return range === "1Y" || range === "YTD" || long ? `${d}/${m}/${y.slice(2)}` : `${d}/${m}`;
  }
  const date = new Date(t);
  const time = date.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
  if (range === "1D" && !long) return time;
  const day = date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
  return long ? `${day} ${time}` : day;
}

type Props = {
  securityId?: string;
  benchmarkId?: string;
  series: RmiPoint[];
  stats: RmiStats | null;
  intraday: boolean;
  isLoading: boolean;
  error: Error | null;
  range: RmiRange;
  onRangeChange: (range: RmiRange) => void;
  height?: number;
};

export function RmiChart({
  securityId,
  benchmarkId,
  series,
  stats,
  intraday,
  isLoading,
  error,
  range,
  onRangeChange,
  height = 300,
}: Props) {
  const above = stats ? stats.rmiEnd >= 100 : true;

  const TooltipBody = ({ active, payload }: TooltipProps<number, string>) => {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload as RmiPoint;
    return (
      <div className="rounded-control border border-gi-rule bg-gi-paper px-2.5 py-2 text-[12px] tabular-nums text-gi-ink shadow-[var(--shadow-pop)]">
        <p className="font-semibold">{formatRmiTime(p.t, intraday, range, true)}</p>
        <p>RMI {formatNumber(p.rmi, 2)}</p>
        <p className="text-gi-muted">
          {securityId} {formatNumber(p.security, 2)}
        </p>
        <p className="text-gi-muted">
          {benchmarkId} {formatNumber(p.benchmark, 2)}
        </p>
      </div>
    );
  };

  return (
    <section className="rounded-card border border-gi-rule bg-gi-paper p-4">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-nav text-[16px] font-semibold text-gi-ink [font-stretch:88%]">
            {securityId} contra {benchmarkId}
          </h3>
          <p className="text-[12px] text-gi-muted">
            100 = mesmo desempenho da referência. Acima de 100, {securityId} foi melhor no período.
          </p>
        </div>
        <fieldset className="m-0 flex flex-wrap gap-1 border-0 p-0">
          <legend className="sr-only">Período</legend>
          {RMI_RANGES.map((r) => (
            <button
              type="button"
              key={r}
              onClick={() => onRangeChange(r)}
              aria-pressed={range === r}
              title={RANGE_LABEL[r]}
              className={cn(
                "rounded-control px-2.5 py-1 font-nav text-[12px] font-semibold [font-stretch:88%] transition-colors [transition-duration:var(--dur-micro)]",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                range === r
                  ? "bg-gi-int text-gi-int-ink"
                  : "text-gi-ink-2 hover:bg-gi-paper-3 hover:text-gi-ink"
              )}
            >
              {r}
            </button>
          ))}
        </fieldset>
      </header>

      {stats && (
        <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
          <span
            className={cn(
              "text-[24px] font-semibold tracking-tight",
              above ? "text-gi-positive" : "text-gi-negative"
            )}
          >
            {formatNumber(stats.rmiEnd, 2)}
          </span>
          <span className="text-[13px] text-gi-ink-2">
            {securityId} {stats.securityReturn >= 0 ? "+" : ""}
            {formatNumber(stats.securityReturn, 2)}% contra {stats.benchmarkReturn >= 0 ? "+" : ""}
            {formatNumber(stats.benchmarkReturn, 2)}% de {benchmarkId} ({RANGE_LABEL[range]})
          </span>
        </div>
      )}

      <div style={{ height }} aria-busy={isLoading}>
        {error ? (
          <p className="pt-8 text-center text-[13px] text-gi-muted">{error.message}</p>
        ) : isLoading ? (
          <div className="h-full animate-pulse rounded-control bg-gi-paper-2 motion-reduce:animate-none" />
        ) : series.length < 2 ? (
          <p className="pt-8 text-center text-[13px] text-gi-muted">
            Sem dados suficientes neste período.
          </p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 5, right: 8, left: -8, bottom: 0 }}>
              <defs>
                <linearGradient id="rmiFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-chart-1)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--color-chart-1)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--color-rule)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="t"
                tickFormatter={(t: string) => formatRmiTime(t, intraday, range)}
                stroke="var(--color-muted)"
                fontSize={10}
                minTickGap={24}
              />
              <YAxis
                domain={["auto", "auto"]}
                stroke="var(--color-muted)"
                fontSize={10}
                tickFormatter={(v: number) => formatNumber(v, 1)}
              />
              <Tooltip content={<TooltipBody />} />
              <ReferenceLine y={100} stroke="var(--color-muted)" strokeDasharray="4 4" />
              <Area
                type="monotone"
                dataKey="rmi"
                stroke="var(--color-chart-1)"
                strokeWidth={2}
                fill="url(#rmiFill)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
