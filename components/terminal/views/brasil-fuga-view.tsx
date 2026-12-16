"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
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
  SignalPanel,
  ViewHeader,
  formatMonth,
  formatNumber,
  formatRefDate,
} from "../ui/brasil-widgets";

interface BrasilFugaViewProps {
  isDarkMode: boolean;
  onBack: () => void;
}

const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function BrasilFugaView({ isDarkMode, onBack }: BrasilFugaViewProps) {
  const colors = isDarkMode ? terminalColors.dark : terminalColors.light;
  const { data, error, isLoading, isFetching, refetch } = useBrasilData();

  const tooltipStyle = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    fontSize: 12,
    borderRadius: 8,
  };
  const axis = { stroke: colors.textSecondary, fontSize: 10 };

  return (
    <div
      className="min-h-screen"
      style={{ backgroundColor: colors.background, color: colors.text }}
    >
      <ViewHeader
        title="Fuga de capital no Brasil"
        subtitle="Fluxo estrangeiro, investimento direto, câmbio e reservas"
        colors={colors}
        onBack={onBack}
        onRefresh={() => refetch()}
        isFetching={isFetching}
      />

      {!data ? (
        <LoadingState colors={colors} error={isLoading ? null : (error as Error | null)} />
      ) : (
        <div className="space-y-3 p-3">
          <Panel
            title="Monitor de pressão de saída"
            colors={colors}
            footnote="Heurística com limites fixos (editáveis em backend/app/brasil.py → THRESHOLDS). Serve para chamar atenção, não é modelo oficial nem previsão."
          >
            <SignalPanel signals={data.fuga.signals} colors={colors} />
          </Panel>

          <IndicatorGrid indicators={data.fuga.indicators} colors={colors} />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
            <Panel
              title="Fluxo cambial contratado (US$ mi/semana)"
              colors={colors}
              footnote="BCB/SGS 13967 (comercial), 13970 (financeiro), 13961 (total). Entradas menos saídas de dólares pelo câmbio. O BC divulga às quartas e revisa as semanas recentes. Barra clara = semana incompleta."
            >
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={data.fuga.fxFlowWeekly}
                    margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="week" tickFormatter={shortDate} minTickGap={20} {...axis} />
                    <YAxis {...axis} tickFormatter={(v: number) => formatNumber(v, 0)} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(d) => `Semana de ${formatRefDate(String(d))}`}
                      formatter={(v: number) => `US$ ${formatNumber(v, 0)} mi`}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <ReferenceLine y={0} stroke={colors.textSecondary} />
                    <Bar
                      dataKey="comercial"
                      name="Comercial"
                      stackId="c"
                      fill="var(--color-chart-2)"
                    >
                      {data.fuga.fxFlowWeekly.map((w) => (
                        <Cell key={w.week} fillOpacity={w.partial ? 0.4 : 1} />
                      ))}
                    </Bar>
                    <Bar dataKey="financeiro" name="Financeiro" stackId="c" fill={colors.accent}>
                      {data.fuga.fxFlowWeekly.map((w) => (
                        <Cell key={w.week} fillOpacity={w.partial ? 0.4 : 1} />
                      ))}
                    </Bar>
                    <Line
                      type="monotone"
                      dataKey="total"
                      name="Total"
                      stroke={colors.text}
                      dot={{ r: 2 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Estrangeiro na B3 (R$ mi/dia)"
              colors={colors}
              footnote="Saldo diário de compras menos vendas de investidores estrangeiros na bolsa (relatório de participação da B3, via API Dados de Mercado)."
            >
              {data.fuga.b3Foreign.status === "ok" ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.fuga.b3Foreign.daily}
                      margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid stroke={colors.border} strokeDasharray="3 3" />
                      <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={20} {...axis} />
                      <YAxis {...axis} tickFormatter={(v: number) => formatNumber(v, 0)} />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        labelFormatter={(d) => formatRefDate(String(d))}
                        formatter={(v: number) => [`R$ ${formatNumber(v, 0)} mi`, "Estrangeiro"]}
                      />
                      <ReferenceLine y={0} stroke={colors.textSecondary} />
                      <Bar dataKey="value" name="Estrangeiro">
                        {data.fuga.b3Foreign.daily.map((p) => (
                          <Cell
                            key={p.date}
                            fill={p.value >= 0 ? colors.accent : colors.negative}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex flex-col justify-center gap-2 text-xs px-4">
                  {data.fuga.b3Foreign.status === "sem-token" ? (
                    <>
                      <p className="font-bold">Fonte opcional, não configurada.</p>
                      <p style={{ color: colors.textSecondary }}>
                        A API Dados de Mercado exige token e não publica plano gratuito nem preço.
                        Peça acesso em api@dadosdemercado.com.br e coloque o token em{" "}
                        <code>.env.local</code> como <code>DADOS_DE_MERCADO_TOKEN</code>. O painel
                        liga sozinho.
                      </p>
                    </>
                  ) : (
                    <p style={{ color: colors.negative }}>
                      Token configurado, mas a API Dados de Mercado não respondeu. Veja a lista de
                      fontes indisponíveis abaixo.
                    </p>
                  )}
                </div>
              )}
            </Panel>

            <Panel
              title="Investimento estrangeiro em carteira (US$ mi/mês)"
              colors={colors}
              footnote="BCB/SGS 22924 (total), 22927 (ações), 22939 (títulos). 'Outros' = total − ações − títulos, majoritariamente fundos. Negativo = estrangeiro tirando dinheiro. Dado mensal, sai cerca de 4 semanas após o fim do mês."
            >
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={data.fuga.portfolioFlows}
                    margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={formatMonth} {...axis} />
                    <YAxis {...axis} tickFormatter={(v: number) => formatNumber(v, 0)} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(d) => formatRefDate(String(d), true)}
                      formatter={(v: number) => `US$ ${formatNumber(v, 0)} mi`}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <ReferenceLine y={0} stroke={colors.textSecondary} />
                    <Bar dataKey="acoes" name="Ações" stackId="f" fill={colors.accent} />
                    <Bar dataKey="titulos" name="Títulos" stackId="f" fill="var(--color-chart-2)" />
                    <Bar dataKey="outros" name="Outros" stackId="f" fill={colors.sparklineGray} />
                    <Line
                      type="monotone"
                      dataKey="total"
                      name="Total"
                      stroke={colors.text}
                      dot={{ r: 2 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Investimento direto no país, IDP (US$ mi/mês)"
              colors={colors}
              footnote="BCB/SGS 22885, líquido. Capital de longo prazo (empresas comprando ou ampliando operações no Brasil)."
            >
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.fuga.fdiMonthly}
                    margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={formatMonth} {...axis} />
                    <YAxis {...axis} tickFormatter={(v: number) => formatNumber(v, 0)} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(d) => formatRefDate(String(d), true)}
                      formatter={(v: number) => [`US$ ${formatNumber(v, 0)} mi`, "IDP"]}
                    />
                    <ReferenceLine y={0} stroke={colors.textSecondary} />
                    <Bar dataKey="value" name="IDP">
                      {data.fuga.fdiMonthly.map((p) => (
                        <Cell key={p.date} fill={p.value >= 0 ? colors.accent : colors.negative} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Dólar PTAX (R$, 12 meses)"
              colors={colors}
              footnote="BCB/SGS 1, cotação de venda. Alta rápida do dólar costuma acompanhar saída de capital."
            >
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={data.fuga.usdbrl}
                    margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={30} {...axis} />
                    <YAxis domain={["auto", "auto"]} {...axis} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(d) => formatRefDate(String(d))}
                      formatter={(v: number) => [`R$ ${formatNumber(v, 4)}`, "PTAX"]}
                    />
                    <Line type="monotone" dataKey="value" stroke={colors.accent} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Reservas internacionais (US$ bi, 12 meses)"
              colors={colors}
              footnote="BCB/SGS 13621. Queda forte pode indicar o BC vendendo dólar para conter saída."
            >
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={data.fuga.reserves.map((p) => ({ date: p.date, value: p.value / 1000 }))}
                    margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid stroke={colors.border} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={30} {...axis} />
                    <YAxis domain={["auto", "auto"]} {...axis} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(d) => formatRefDate(String(d))}
                      formatter={(v: number) => [`US$ ${formatNumber(v, 1)} bi`, "Reservas"]}
                    />
                    <Line
                      type="monotone"
                      dataKey="value"
                      stroke="var(--color-chart-2)"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <ErrorList errors={data.errors} colors={colors} />
          <p className="text-[10px]" style={{ color: colors.textSecondary }}>
            Atualizado em {new Date(data.generatedAt).toLocaleString("pt-BR")}. Fontes públicas e
            gratuitas: Banco Central (SGS), FRED e Yahoo Finance. Fluxo da B3 opcional via Dados de
            Mercado (requer token). Não é recomendação de investimento.
          </p>
        </div>
      )}
    </div>
  );
}
