"use client";

import type { AgendaItem, Flow, Painel, Rates, StripItem } from "@/lib/painel/types";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { usePainelData } from "../hooks/usePainelData";
import { cn } from "../lib/theme-config";
import { formatNumber } from "../ui/brasil-widgets";

const signed = (v: number, digits = 2, suffix = "%") =>
  `${v > 0 ? "+" : ""}${formatNumber(v, digits)}${suffix}`;
const tone = (v: number | null | undefined) =>
  v == null || v === 0 ? "text-gi-muted" : v > 0 ? "text-gi-positive" : "text-gi-negative";
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const tooltipStyle = {
  backgroundColor: "var(--color-paper)",
  borderColor: "var(--color-rule)",
  borderRadius: 8,
  fontSize: 12,
};

// ------------------------------------------------------------------ building blocks

function Section({
  title,
  aside,
  children,
  className,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-card border border-gi-rule bg-gi-paper p-4", className)}>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-nav text-[16px] font-semibold tracking-tight text-gi-ink [font-stretch:88%]">
          {title}
        </h2>
        {aside && <div className="text-[11px] text-gi-muted">{aside}</div>}
      </header>
      {children}
    </section>
  );
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const w = 120;
  const h = 36;
  const xy = values.map(
    (v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / span) * (h - 6)}`
  );
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-9 w-full"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polygon points={`0,${h} ${xy.join(" ")} ${w},${h}`} fill="var(--color-interactive-soft)" />
      <polyline
        points={xy.join(" ")}
        fill="none"
        stroke="var(--color-chart-1)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

// Where today sits between the 52-week low and high, with both ends written out.
function RangeBar({
  lo,
  hi,
  value,
  digits,
}: {
  lo: number;
  hi: number;
  value: number;
  digits: number;
}) {
  const pos = Math.min(100, Math.max(0, ((value - lo) / (hi - lo || 1)) * 100));
  return (
    <div title={`${Math.round(pos)}% da faixa de 52 semanas`}>
      <div className="relative h-[3px] rounded-pill bg-gi-paper-3">
        <span
          className="absolute inset-y-0 left-0 rounded-pill bg-gi-rule-2"
          style={{ width: `${pos}%` }}
        />
        <span
          className="absolute top-1/2 h-3 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-pill bg-gi-ink"
          style={{ left: `${pos}%` }}
        />
      </div>
      <div className="mt-1.5 flex justify-between gap-2 text-[10px] tabular-nums text-gi-muted">
        <span>mín. 52s {formatNumber(lo, digits)}</span>
        <span>máx. {formatNumber(hi, digits)}</span>
      </div>
    </div>
  );
}

function DeltaChip({ value }: { value: number }) {
  const up = value > 0;
  const down = value < 0;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-pill px-2 py-0.5 text-[13px] font-semibold tabular-nums",
        up && "bg-gi-positive-soft text-gi-positive",
        down && "bg-gi-negative-soft text-gi-negative",
        !up && !down && "bg-gi-paper-3 text-gi-muted"
      )}
    >
      {up ? "▲" : down ? "▼" : ""}
      {signed(value)}
    </span>
  );
}

function MarketCell({ item, className }: { item: StripItem; className?: string }) {
  const digits = item.unit === "R$" ? (item.value != null && item.value < 20 ? 4 : 2) : 0;
  const atypical = item.z != null && Math.abs(item.z) >= 2;
  return (
    <article className={cn("flex min-w-0 flex-col gap-2 px-4 py-3.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="truncate font-nav text-[14px] font-semibold text-gi-ink [font-stretch:88%]">
          {item.label}
        </h3>
        <span className="shrink-0 text-[10px] text-gi-muted" title={item.note ?? undefined}>
          {item.symbol}
        </span>
      </div>
      {item.value == null ? (
        <p className="text-[13px] text-gi-muted">Sem cotação agora</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="text-[26px] font-semibold leading-none tracking-tight tabular-nums text-gi-ink">
              {item.unit === "R$" && <span className="mr-1 text-[15px] text-gi-muted">R$</span>}
              {formatNumber(item.value, digits)}
            </span>
            {item.d1 != null && <DeltaChip value={item.d1} />}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums">
            <span className="text-gi-muted">
              30d{" "}
              <span className={tone(item.m1)}>{item.m1 != null ? signed(item.m1, 1) : "—"}</span>
            </span>
            <span className="text-gi-muted">
              Ano{" "}
              <span className={tone(item.ytd)}>{item.ytd != null ? signed(item.ytd, 1) : "—"}</span>
            </span>
            {atypical && (
              <span
                className="ml-auto rounded-pill border border-gi-rule-2 px-1.5 text-gi-warning"
                title="Variação do dia acima de 2 desvios-padrão das variações diárias do último ano"
              >
                atípico {formatNumber(Math.abs(item.z ?? 0), 1)}σ
              </span>
            )}
          </div>
          {item.spark && <Spark values={item.spark} />}
          {item.hi52 != null && item.lo52 != null && (
            <RangeBar lo={item.lo52} hi={item.hi52} value={item.value} digits={digits} />
          )}
          {item.note && <p className="text-[10px] text-gi-muted">{item.note}</p>}
        </>
      )}
    </article>
  );
}

// One market per strip, cells divided by hairlines like a ledger rather than floating cards.
function Ledger({ title, aside, items }: { title: string; aside?: string; items: StripItem[] }) {
  if (!items.length) return null;
  return (
    <section className="overflow-hidden rounded-card border border-gi-rule bg-gi-paper">
      <header className="flex items-baseline justify-between gap-3 px-4 pb-2.5 pt-3">
        <h2 className="font-nav text-[16px] font-semibold tracking-tight text-gi-ink [font-stretch:88%]">
          {title}
        </h2>
        {aside && <span className="text-[11px] text-gi-muted">{aside}</span>}
      </header>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((item) => (
          <MarketCell
            key={item.id}
            item={item}
            className="border-t border-gi-rule sm:even:border-l xl:border-l xl:first:border-l-0"
          />
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ masthead

// Regular hours only (B3 10h to 17h Brasília, NYSE 9h30 to 16h New York); holidays are not known here.
function sessionOpen(timeZone: string, open: number, close: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  if (get("weekday") === "Sat" || get("weekday") === "Sun") return false;
  const mins = Number(get("hour")) * 60 + Number(get("minute"));
  return mins >= open && mins < close;
}

function SessionChip({ name, open }: { name: string; open: boolean }) {
  return (
    <span
      className="rounded-pill border border-gi-panel-rule px-2.5 py-1 text-gi-panel-muted"
      title="Horário regular de negociação; não considera feriados"
    >
      {name} <span className="font-semibold text-gi-panel-ink">{open ? "aberta" : "fechada"}</span>
    </span>
  );
}

function Masthead({ data }: { data: Painel }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const text = data.brief.map((l) => `${l.topic}: ${l.text}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  const today = new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Sao_Paulo",
  });
  return (
    <section className="overflow-hidden rounded-card bg-gi-panel text-gi-panel-ink">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-gi-panel-rule px-5 pb-4 pt-5">
        <div>
          <h1 className="font-nav text-[26px] font-semibold leading-tight tracking-tight [font-stretch:88%]">
            {today.charAt(0).toUpperCase() + today.slice(1)}
          </h1>
          {/* The brand mark: the one rosé stroke on the screen's first panel. */}
          <span
            className="mt-2 block h-[3px] w-10 rounded-pill bg-gi-panel-accent"
            aria-hidden="true"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <SessionChip name="B3" open={sessionOpen("America/Sao_Paulo", 600, 1020)} />
          <SessionChip name="Nova York" open={sessionOpen("America/New_York", 570, 960)} />
          <button
            type="button"
            onClick={copy}
            className="flex items-center gap-1.5 rounded-pill bg-gi-panel-2 px-3 py-1 text-gi-panel-ink transition-colors [transition-duration:var(--dur-micro)] hover:bg-gi-panel-rule focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-panel-accent)]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copiado" : "Copiar resumo"}
          </button>
        </div>
      </div>
      <div className="px-5 pb-5 pt-4">
        <h2 className="mb-3 font-nav text-[15px] font-semibold text-gi-panel-accent [font-stretch:88%]">
          O que mudou
        </h2>
        <ul className="grid gap-x-8 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
          {data.brief.map((line) => (
            <li key={line.topic} className="min-w-0">
              <span className="block font-nav text-[12px] font-semibold text-gi-panel-muted [font-stretch:88%]">
                {line.topic}
              </span>
              <span className="mt-0.5 block text-[14px] leading-snug">{line.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ panels

function bpCell(v: number | null | undefined) {
  if (v == null) return <span className="sr-only">sem dado</span>;
  // A rate rising is not good or bad by itself: direction in ink, not red/green.
  return <span className="text-gi-ink-2">{`${v > 0 ? "+" : ""}${v}`}</span>;
}

type RateRow = {
  label: string;
  rate: number | null;
  d1?: number | null;
  w1?: number | null;
  m1?: number | null;
  asOf?: string | null;
};

function RatesTable({ rates }: { rates: Rates }) {
  const anchors = [rates.di?.short, rates.di?.long].filter(
    (a): a is NonNullable<typeof a> => a != null
  );
  const rows: RateRow[] = [
    { label: "Selic meta", rate: rates.selic.rate, asOf: rates.selic.asOf },
    { label: "CDI", rate: rates.cdi.rate, asOf: rates.cdi.asOf },
    ...anchors.map((a) => ({
      label: a.label,
      rate: a.rate,
      d1: a.d1bp,
      w1: a.w1bp,
      m1: a.m1bp,
      asOf: rates.di?.asOf,
    })),
    ...rates.us.map((u) => ({
      label: u.label,
      rate: u.rate,
      d1: u.d1bp,
      m1: u.m1bp,
      asOf: u.asOf,
    })),
  ];
  return (
    <table className="w-full text-[13px] tabular-nums">
      <thead>
        <tr className="text-left text-[11px] text-gi-muted">
          <th className="pb-1.5 font-normal">Taxa</th>
          <th className="pb-1.5 text-right font-normal">% a.a.</th>
          <th className="pb-1.5 text-right font-normal">1d (bp)</th>
          <th className="pb-1.5 text-right font-normal">1sem</th>
          <th className="pb-1.5 text-right font-normal">1mês</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className="border-t border-gi-rule">
            <td className="py-1.5 text-gi-ink" title={r.asOf ? `ref. ${ddmm(r.asOf)}` : undefined}>
              {r.label}
            </td>
            <td className="py-1.5 text-right font-semibold text-gi-ink">
              {r.rate != null ? formatNumber(r.rate, 2) : "—"}
            </td>
            <td className="py-1.5 text-right">{bpCell(r.d1)}</td>
            <td className="py-1.5 text-right">{bpCell(r.w1)}</td>
            <td className="py-1.5 text-right">{bpCell(r.m1)}</td>
          </tr>
        ))}
        {rates.differential != null && (
          <tr className="border-t border-gi-rule-2">
            <td className="py-1.5 font-medium text-gi-ink">Diferencial Selic − Fed</td>
            <td className="py-1.5 text-right font-semibold text-gi-ink">
              {formatNumber(rates.differential, 2)} pp
            </td>
            <td colSpan={3} />
          </tr>
        )}
      </tbody>
    </table>
  );
}

function CopomLine({ rates }: { rates: Rates }) {
  const c = rates.copom;
  if (!c || rates.selic.rate == null) return null;
  const move = Math.round((c.median - rates.selic.rate) * 100);
  const what = move === 0 ? "manutenção" : move < 0 ? `corte de ${-move} bp` : `alta de ${move} bp`;
  return (
    <p className="mt-3 rounded-control bg-gi-int-soft px-3 py-2 text-[13px] text-gi-ink">
      Próximo Copom ({c.meeting}
      {c.date ? `, ${ddmm(c.date)}` : ""}): Focus espera <strong>{what}</strong>, Selic em{" "}
      {formatNumber(c.median, 2)}%.
    </p>
  );
}

function DiCurveChart({ rates }: { rates: Rates }) {
  const di = rates.di;
  if (!di) return <p className="text-[13px] text-gi-muted">Curva DI indisponível agora.</p>;
  const w1 = new Map(di.w1?.points.map((p) => [p.maturity, p.rate]));
  const m1 = new Map(di.m1?.points.map((p) => [p.maturity, p.rate]));
  const data = di.vertices.map((v) => ({
    label: v.label,
    hoje: v.rate,
    semana: w1.get(v.maturity) ?? null,
    mes: m1.get(v.maturity) ?? null,
  }));
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
          <CartesianGrid stroke="var(--color-rule)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" stroke="var(--color-muted)" fontSize={10} minTickGap={10} />
          <YAxis domain={["auto", "auto"]} stroke="var(--color-muted)" fontSize={10} unit="%" />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(v: number) => `${formatNumber(v, 3)}%`}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {rates.selic.rate != null && (
            <ReferenceLine
              y={rates.selic.rate}
              stroke="var(--color-muted)"
              strokeDasharray="2 4"
              label={{
                value: "Selic",
                fontSize: 10,
                fill: "var(--color-muted)",
                position: "insideTopLeft",
              }}
            />
          )}
          <Line
            type="monotone"
            dataKey="hoje"
            name={`Fechamento ${ddmm(di.asOf)}`}
            stroke="var(--color-chart-1)"
            strokeWidth={2.5}
            dot={{ r: 2.5 }}
          />
          {di.w1 && (
            <Line
              type="monotone"
              dataKey="semana"
              name={ddmm(di.w1.asOf)}
              stroke="var(--color-chart-2)"
              strokeWidth={1.5}
              strokeDasharray="5 3"
              dot={false}
            />
          )}
          {di.m1 && (
            <Line
              type="monotone"
              dataKey="mes"
              name={ddmm(di.m1.asOf)}
              stroke="var(--color-chart-3)"
              strokeWidth={1.5}
              strokeDasharray="2 3"
              dot={false}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function FlowPanel({ flow }: { flow: Flow | null }) {
  if (!flow) return <p className="text-[13px] text-gi-muted">Fluxo cambial indisponível agora.</p>;
  const better = flow.ytd >= flow.ytdPrev;
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 tabular-nums">
        <div>
          <div className="text-[11px] text-gi-muted">Acumulado {flow.year}</div>
          <div className={cn("text-[24px] font-semibold tracking-tight", tone(flow.ytd))}>
            US$ {formatNumber(flow.ytd / 1000, 1)} bi
          </div>
        </div>
        <div>
          <div className="text-[11px] text-gi-muted">Mesmo período de {flow.year - 1}</div>
          <div className="text-[24px] font-semibold tracking-tight text-gi-ink-2">
            US$ {formatNumber(flow.ytdPrev / 1000, 1)} bi
          </div>
          <div className="text-[11px] text-gi-muted">
            {better ? "entrada maior que no ano passado" : "entrada menor que no ano passado"}
          </div>
        </div>
      </div>
      <div className="h-36">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={flow.weekly} margin={{ top: 0, right: 0, left: -18, bottom: 0 }}>
            <XAxis
              dataKey="week"
              tickFormatter={ddmm}
              stroke="var(--color-muted)"
              fontSize={10}
              minTickGap={8}
            />
            <YAxis
              stroke="var(--color-muted)"
              fontSize={10}
              tickFormatter={(v: number) => formatNumber(v / 1000, 0)}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ fill: "var(--color-paper-3)" }}
              labelFormatter={(d) => `Semana de ${ddmm(String(d))}`}
              formatter={(v: number) => [`US$ ${formatNumber(v / 1000, 2)} bi`, "Saldo"]}
            />
            <ReferenceLine y={0} stroke="var(--color-muted)" />
            <Bar dataKey="total" radius={[3, 3, 3, 3]}>
              {flow.weekly.map((w) => (
                <Cell
                  key={w.week}
                  fill={w.total >= 0 ? "var(--color-chart-1)" : "var(--color-negative)"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

function Agenda({ items }: { items: AgendaItem[] }) {
  if (!items.length) {
    return <p className="text-[13px] text-gi-muted">Sem eventos relevantes nos próximos dias.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-[13px] tabular-nums">
        <thead>
          <tr className="text-left text-[11px] text-gi-muted">
            <th className="pb-1.5 font-normal">Quando</th>
            <th className="pb-1.5 font-normal">Evento</th>
            <th className="pb-1.5 text-right font-normal">Anterior</th>
            <th className="pb-1.5 text-right font-normal">Consenso</th>
          </tr>
        </thead>
        <tbody>
          {items.map((e) => {
            const d = new Date(e.date);
            return (
              <tr key={`${e.date}-${e.title}`} className="border-t border-gi-rule align-top">
                <td className="whitespace-nowrap py-1.5 pr-3 text-gi-ink-2">
                  {d.toLocaleDateString("pt-BR", {
                    weekday: "short",
                    day: "2-digit",
                    month: "2-digit",
                  })}{" "}
                  <span className="text-gi-muted">
                    {d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </td>
                <td className="py-1.5 pr-3 text-gi-ink">
                  <span className="mr-1.5 rounded-pill bg-gi-paper-3 px-1.5 text-[10px] text-gi-ink-2">
                    {e.country}
                  </span>
                  {e.title}
                </td>
                <td className="py-1.5 text-right text-gi-ink-2">{e.previous ?? "—"}</td>
                <td className="py-1.5 text-right font-semibold text-gi-ink">
                  {e.consensus ?? "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ screen

export function PainelView() {
  const { data, error, isLoading } = usePainelData();

  if (!data) {
    return (
      <div className="min-h-[calc(100dvh-49px)] bg-gi-paper-2">
        <div className="mx-auto max-w-[1600px] space-y-3 p-3" aria-busy="true">
          <div className="rounded-card bg-gi-panel px-5 py-6 text-[13px] text-gi-panel-muted">
            {isLoading ? "Montando o painel…" : (error as Error | null)?.message}
          </div>
          {[0, 1].map((row) => (
            <div
              key={row}
              className="h-56 animate-pulse rounded-card border border-gi-rule bg-gi-paper motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>
    );
  }

  const pick = (ids: string[]) =>
    ids.map((id) => data.strip.find((s) => s.id === id)).filter((s): s is StripItem => s != null);

  return (
    <div className="min-h-[calc(100dvh-49px)] bg-gi-paper-2">
      <div className="mx-auto max-w-[1600px] space-y-3 p-3">
        <Masthead data={data} />

        <Ledger
          title="Brasil"
          aside="Bolsa e câmbio"
          items={pick(["ibov", "smll", "usdbrl", "eurbrl"])}
        />
        <Ledger
          title="Exterior"
          aside="Bolsas dos EUA"
          items={pick(["spx", "dow", "ndx", "rut"])}
        />

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
          <Section title="Juros" aside="bp = pontos-base" className="xl:col-span-5">
            <RatesTable rates={data.rates} />
            <CopomLine rates={data.rates} />
          </Section>
          <Section
            title="Curva DI pré"
            aside={data.rates.di ? `B3, ajuste de ${ddmm(data.rates.di.asOf)}` : undefined}
            className="xl:col-span-7"
          >
            <DiCurveChart rates={data.rates} />
          </Section>
        </div>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
          <Section
            title="Entrada e saída de dólares"
            aside={data.flow ? `BCB, dado até ${ddmm(data.flow.asOf)}` : undefined}
            className="xl:col-span-5"
          >
            <FlowPanel flow={data.flow} />
          </Section>
          <Section title="Agenda" aside="EUA: ForexFactory; Brasil: IBGE" className="xl:col-span-7">
            <Agenda items={data.agenda} />
          </Section>
        </div>

        <p className="px-1 pb-2 text-[11px] text-gi-muted">
          {data.delayNote} Atualizado às {new Date(data.generatedAt).toLocaleTimeString("pt-BR")}.
          Não é recomendação de investimento.
        </p>
      </div>
    </div>
  );
}
