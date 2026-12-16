"use client";

import { useMemo } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useBrasilData } from "../hooks/useBrasilData";
import { terminalColors } from "../lib/theme-config";
import {
  ErrorList,
  IndicatorGrid,
  LoadingState,
  Panel,
  ViewHeader,
  formatMonth,
  formatNumber,
  formatRefDate,
} from "../ui/brasil-widgets";

interface BrasilJurosViewProps {
  isDarkMode: boolean;
  onBack: () => void;
}

export function BrasilJurosView({ isDarkMode, onBack }: BrasilJurosViewProps) {
  const colors = isDarkMode ? terminalColors.dark : terminalColors.light;
  const { data, error, isLoading, isFetching, refetch } = useBrasilData();

  // Join monthly Selic and IPCA 12m on the month key; real rate derived per month.
  const chartData = useMemo(() => {
    if (!data) return [];
    const ipcaByMonth = new Map(data.juros.ipcaHistory.map((p) => [p.date.slice(0, 7), p.value]));
    return data.juros.selicHistory.map((p) => {
      const ipca = ipcaByMonth.get(p.date.slice(0, 7)) ?? null;
      return {
        date: p.date,
        selic: p.value,
        ipca,
        real: ipca !== null ? ((1 + p.value / 100) / (1 + ipca / 100) - 1) * 100 : null,
      };
    });
  }, [data]);

  const focusYears = useMemo(() => {
    const years = new Set<string>();
    for (const row of data?.juros.focus ?? []) {
      for (const y of Object.keys(row.byYear)) years.add(y);
    }
    return [...years].sort().slice(0, 4);
  }, [data]);

  return (
    <div
      className="min-h-screen"
      style={{ backgroundColor: colors.background, color: colors.text }}
    >
      <ViewHeader
        title="Juros no Brasil"
        subtitle="Selic, inflação, juro real, expectativas Focus e diferencial com os EUA"
        colors={colors}
        onBack={onBack}
        onRefresh={() => refetch()}
        isFetching={isFetching}
      />

      {!data ? (
        <LoadingState colors={colors} error={isLoading ? null : (error as Error | null)} />
      ) : (
        <div className="space-y-3 p-3">
          <IndicatorGrid indicators={data.juros.indicators} colors={colors} />

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-2">
            <div className="xl:col-span-2">
              <Panel
                title="Selic efetiva vs IPCA 12 meses (5 anos)"
                colors={colors}
                footnote="Selic: BCB/SGS 4189 (acumulada no mês, anualizada). IPCA: BCB/SGS 13522. Juro real = (1+Selic)/(1+IPCA)−1."
              >
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={chartData}
                      margin={{ top: 5, right: 10, left: -10, bottom: 0 }}
                    >
                      <CartesianGrid stroke={colors.border} strokeDasharray="3 3" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatMonth}
                        stroke={colors.textSecondary}
                        fontSize={10}
                        minTickGap={24}
                      />
                      <YAxis stroke={colors.textSecondary} fontSize={10} unit="%" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: colors.background,
                          borderColor: colors.border,
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                        labelFormatter={(d) => formatRefDate(String(d), true)}
                        formatter={(v: number) => `${formatNumber(v)}%`}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="stepAfter"
                        dataKey="selic"
                        name="Selic"
                        stroke={colors.accent}
                        dot={false}
                        strokeWidth={2}
                      />
                      <Line
                        type="monotone"
                        dataKey="ipca"
                        name="IPCA 12m"
                        stroke="var(--color-ink-2)"
                        dot={false}
                        strokeWidth={2}
                      />
                      <Line
                        type="monotone"
                        dataKey="real"
                        name="Juro real"
                        stroke={colors.textSecondary}
                        dot={false}
                        strokeDasharray="4 3"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>

            <Panel
              title="Expectativas Focus (mediana)"
              colors={colors}
              footnote={`Pesquisa de ${formatRefDate(data.juros.focus[0]?.surveyDate ?? null)}. Selic e câmbio: fim de ano; IPCA: variação no ano.`}
            >
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr style={{ color: colors.textSecondary }}>
                    <th className="text-left py-1">Indicador</th>
                    {focusYears.map((y) => (
                      <th key={y} className="text-right py-1">
                        {y}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.juros.focus.map((row) => (
                    <tr
                      key={row.indicator}
                      className="border-t"
                      style={{ borderColor: colors.border }}
                    >
                      <td className="py-1">{row.indicator}</td>
                      {focusYears.map((y) => (
                        <td key={y} className="text-right py-1">
                          {row.byYear[y] !== undefined ? formatNumber(row.byYear[y]) : "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>

          <ErrorList errors={data.errors} colors={colors} />
          <p className="text-[10px]" style={{ color: colors.textSecondary }}>
            Atualizado em {new Date(data.generatedAt).toLocaleString("pt-BR")}. Fontes públicas e
            gratuitas: Banco Central (SGS e Focus) e FRED (St. Louis Fed). Não é recomendação de
            investimento.
          </p>
        </div>
      )}
    </div>
  );
}
