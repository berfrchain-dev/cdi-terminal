"use client";

import type { Indicator, Signal, SignalLevel, Unit } from "@/lib/brasil/types";
import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { TerminalButton } from "../core/terminal-button";
import { type terminalColors, cn } from "../lib/theme-config";

export type Palette = (typeof terminalColors)["dark"];

// Indicators where a rise is bad news (shown red when going up).
const UP_IS_BAD = new Set(["ptax", "ipca-12m", "lucros-12m"]);
// Neither direction is good or bad per se (a Selic cut helps growth, hurts carry).
const NEUTRAL_CHANGE = new Set(["selic-meta"]);

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function formatNumber(value: number, digits = 2) {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatValue(value: number | null, unit: Unit) {
  if (value === null) return "—";
  switch (unit) {
    case "% a.a.":
      return `${formatNumber(value)}% a.a.`;
    case "%":
      return `${formatNumber(value)}%`;
    case "pp":
      return `${formatNumber(value)} pp`;
    case "US$ mi":
      return `US$ ${formatNumber(value, 0)} mi`;
    case "US$ bi":
      return `US$ ${formatNumber(value, 1)} bi`;
    case "R$ mi":
      return `R$ ${formatNumber(value, 0)} mi`;
    case "R$":
      return `R$ ${formatNumber(value, 4)}`;
    case "US$":
      return `US$ ${formatNumber(value)}`;
    default:
      return formatNumber(value);
  }
}

export function formatMonth(iso: string) {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}`;
}

export function formatRefDate(iso: string | null, monthly?: boolean) {
  if (!iso) return "—";
  if (monthly) return `${MONTHS[Number(iso.slice(5, 7)) - 1]}/${iso.slice(0, 4)}`;
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function ViewHeader({
  title,
  subtitle,
  onRefresh,
  isFetching,
}: {
  title: string;
  subtitle?: string;
  colors: Palette;
  // Kept for callers; navigation now lives in the persistent header tabs.
  onBack?: () => void;
  onRefresh: () => void;
  isFetching: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-gi-rule bg-gi-paper px-3 py-2">
      <h1 className="font-display text-[17px] font-semibold tracking-tight text-gi-ink">{title}</h1>
      {subtitle && <span className="text-[13px] text-gi-muted">{subtitle}</span>}
      <div className="ml-auto">
        <TerminalButton color="accent" onClick={onRefresh} disabled={isFetching}>
          {isFetching ? (
            <RefreshCw className="animate-spin motion-reduce:animate-none" />
          ) : (
            "Atualizar"
          )}
        </TerminalButton>
      </div>
    </div>
  );
}

export function Panel({
  title,
  children,
  footnote,
}: {
  title: string;
  colors: Palette;
  children: ReactNode;
  footnote?: string;
}) {
  return (
    <section className="rounded-card bg-gi-paper p-4 shadow-[var(--shadow-card)]">
      <h2 className="mb-3 text-[13px] font-semibold text-gi-ink">{title}</h2>
      {children}
      {footnote && <p className="mt-3 text-[11px] leading-snug text-gi-muted">{footnote}</p>}
    </section>
  );
}

export function IndicatorGrid({
  indicators,
}: {
  indicators: Indicator[];
  colors: Palette;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {indicators.map((ind) => {
        const change = ind.change;
        const bad = change ? (UP_IS_BAD.has(ind.id) ? change.value > 0 : change.value < 0) : false;
        const changeColor = NEUTRAL_CHANGE.has(ind.id)
          ? "text-gi-ink-2"
          : bad
            ? "text-gi-negative"
            : "text-gi-positive";
        return (
          <div
            key={ind.id}
            className="flex flex-col rounded-card bg-gi-paper-2 p-3 shadow-[var(--shadow-card)]"
            title={ind.note}
          >
            <div className="text-[12px] text-gi-muted">{ind.label}</div>
            <div className="mt-0.5 font-display text-[22px] font-semibold leading-tight tracking-tight text-gi-ink">
              {formatValue(ind.value, ind.unit)}
            </div>
            {change && (
              <div className="mt-0.5 flex gap-1.5 text-[12px]">
                <span className={cn("font-medium", changeColor)}>
                  {change.value > 0 ? "▲ +" : change.value < 0 ? "▼ " : ""}
                  {formatValue(change.value, change.unit)}
                </span>
                <span className="text-gi-muted">{change.label}</span>
              </div>
            )}
            {ind.note && (
              <div className="mt-1.5 text-[11px] leading-snug text-gi-muted">{ind.note}</div>
            )}
            <div className="mt-auto flex justify-between gap-2 pt-2 text-[11px] text-gi-muted">
              <span>{ind.source}</span>
              <span className="flex items-center gap-1.5">
                ref. {formatRefDate(ind.refDate, ind.frequency === "monthly")}
                {ind.stale && (
                  <span className="rounded-pill bg-gi-paper-3 px-1.5 text-gi-warning">cache</span>
                )}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const LEVEL_STYLE: Record<SignalLevel, { label: string; className: string }> = {
  ok: {
    label: "Ok",
    className: "bg-[color-mix(in_oklab,var(--color-positive)_14%,transparent)] text-gi-positive",
  },
  alerta: {
    label: "Alerta",
    className: "bg-[color-mix(in_oklab,var(--color-warning)_16%,transparent)] text-gi-warning",
  },
  critico: {
    label: "Crítico",
    className: "bg-[color-mix(in_oklab,var(--color-negative)_14%,transparent)] text-gi-negative",
  },
  "sem-dado": { label: "Sem dado", className: "bg-gi-paper-3 text-gi-muted" },
};

export function SignalPanel({ signals }: { signals: Signal[]; colors: Palette }) {
  const counts = signals.reduce<Record<SignalLevel, number>>(
    (acc, s) => {
      acc[s.level]++;
      return acc;
    },
    { ok: 0, alerta: 0, critico: 0, "sem-dado": 0 }
  );
  const overall: SignalLevel =
    counts.critico >= 2 || (counts.critico >= 1 && counts.alerta >= 2)
      ? "critico"
      : counts.critico + counts.alerta >= 2
        ? "alerta"
        : "ok";
  const overallLabel = overall === "critico" ? "alta" : overall === "alerta" ? "moderada" : "baixa";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span
          className={cn(
            "rounded-pill px-3 py-1 text-[14px] font-semibold",
            LEVEL_STYLE[overall].className
          )}
        >
          Pressão de saída: {overallLabel}
        </span>
        <span className="flex gap-3 text-[12px] text-gi-muted">
          <span>{counts.critico} crítico</span>
          <span>{counts.alerta} alerta</span>
          <span>{counts.ok} ok</span>
          {counts["sem-dado"] > 0 && <span>{counts["sem-dado"]} sem dado</span>}
        </span>
      </div>
      <table className="w-full text-[13px]">
        <tbody>
          {signals.map((s) => (
            <tr key={s.id} className="border-t border-gi-rule">
              <td className="w-24 py-1.5 pr-2">
                <span
                  className={cn(
                    "rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                    LEVEL_STYLE[s.level].className
                  )}
                >
                  {LEVEL_STYLE[s.level].label}
                </span>
              </td>
              <td className="py-1.5 pr-2 text-gi-ink">{s.label}</td>
              <td className="whitespace-nowrap py-1.5 pr-2 text-right font-semibold text-gi-ink">
                {s.detail}
              </td>
              <td className="hidden py-1.5 pl-2 text-[12px] text-gi-muted md:table-cell">
                {s.rule}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ErrorList({ errors }: { errors: string[]; colors: Palette }) {
  if (!errors.length) return null;
  return (
    <div className="rounded-card bg-[color-mix(in_oklab,var(--color-negative)_8%,transparent)] p-3 text-[12px] text-gi-ink-2">
      <div className="font-semibold text-gi-negative">
        Fontes indisponíveis agora (sem cópia em cache):
      </div>
      <ul className="mt-1 list-disc pl-4">
        {errors.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </div>
  );
}

// Skeleton in the shape of the screen to come: the indicator grid and two panels.
export function LoadingState({ error }: { colors: Palette; error?: Error | null }) {
  if (error) {
    return <div className="p-6 text-[13px] text-gi-negative">{error.message}</div>;
  }
  return (
    <div className="space-y-2 p-2" aria-busy="true">
      <p className="px-1 text-[13px] text-gi-muted">
        Carregando séries do Banco Central… a primeira carga pode levar até 40s (API pública lenta).
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            key={i}
            className="h-28 animate-pulse rounded-card bg-gi-paper-2 motion-reduce:animate-none"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
        <div className="h-72 animate-pulse rounded-card bg-gi-paper-2 motion-reduce:animate-none" />
        <div className="h-72 animate-pulse rounded-card bg-gi-paper-2 motion-reduce:animate-none" />
      </div>
    </div>
  );
}
