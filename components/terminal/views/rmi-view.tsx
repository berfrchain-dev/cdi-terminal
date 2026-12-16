"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAtom } from "jotai";
import { useEffect } from "react";
import {
  isDarkModeAtom,
  rmiBenchmarkIndexAtom,
  rmiSelectedRegionAtom,
  rmiSelectedSecurityAtom,
  rmiTimeRangeAtom,
} from "../atoms";
import { TerminalButton } from "../core/terminal-button";
import { useMarketDataQuery } from "../hooks/useMarketDataQuery";
import { useRmiData } from "../hooks/useRmiData";
import { terminalColors } from "../lib/theme-config";
import type { MarketItem } from "../types";
import { AiMarketAnalysis } from "../ui/ai-market-analysis";
import { formatNumber } from "../ui/brasil-widgets";
import { RANGE_LABEL, RmiChart, formatRmiTime } from "../ui/rmi-chart";

export function RmiView() {
  // Global state
  const [isDarkMode] = useAtom(isDarkModeAtom);
  const colors = isDarkMode ? terminalColors.dark : terminalColors.light;
  const { marketData, isLoading, error, refreshData } = useMarketDataQuery();

  // RMI-specific state
  const [selectedRegion, setSelectedRegion] = useAtom(rmiSelectedRegionAtom);
  const [selectedSecurity, setSelectedSecurity] = useAtom(rmiSelectedSecurityAtom);
  const [benchmarkIndex, setBenchmarkIndex] = useAtom(rmiBenchmarkIndexAtom);
  const [timeRange, setTimeRange] = useAtom(rmiTimeRangeAtom);
  // Real closes of both indices over the range, paired into the RMI (shared by all tabs).
  const rmi = useRmiData(selectedSecurity, benchmarkIndex, timeRange);

  // Get all available securities for the selected region
  const securities: MarketItem[] = marketData[selectedRegion] || [];

  useEffect(() => {
    const availableBenchmarks = securities.filter((item) => item.id !== selectedSecurity);

    if (availableBenchmarks.length === 0) {
      // No valid benchmarks to select (e.g., only one security in total)
      if (benchmarkIndex !== undefined) {
        // only update if it needs to be cleared
        setBenchmarkIndex(undefined);
      }
      return;
    }

    const currentBenchmarkIsValid = availableBenchmarks.some((item) => item.id === benchmarkIndex);

    if (!currentBenchmarkIsValid) {
      // Current benchmark is not valid (either undefined or same as selectedSecurity)
      // Try to set SPX:IND if it's available
      const spxBenchmark = availableBenchmarks.find((item) => item.id === "SPX:IND");
      if (spxBenchmark) {
        setBenchmarkIndex(spxBenchmark.id);
      } else {
        // Otherwise, set the first available benchmark
        setBenchmarkIndex(availableBenchmarks[0].id);
      }
    }
    // If currentBenchmarkIsValid is true, benchmarkIndex is already fine.
  }, [selectedSecurity, securities, benchmarkIndex, setBenchmarkIndex]);

  // Handle loading state
  if (isLoading) {
    return (
      <div className="p-4" style={{ backgroundColor: colors.background }}>
        <h2 className="mb-4 font-nav text-[18px] font-semibold [font-stretch:88%]">
          Índice relativo (RMI)
        </h2>
        <Skeleton className="h-[400px] w-full" />
      </div>
    );
  }

  // Handle error state
  if (error || !marketData) {
    return (
      <div className="p-4" style={{ backgroundColor: colors.background, color: colors.text }}>
        <h2 className="mb-4 font-nav text-[18px] font-semibold [font-stretch:88%]">
          Índice relativo (RMI)
        </h2>
        <div className="p-4 border rounded-sm" style={{ borderColor: colors.border }}>
          <p>Não foi possível carregar os índices agora.</p>
          <TerminalButton color="accent" className="mt-4" onClick={refreshData}>
            Tentar de novo
          </TerminalButton>
        </div>
      </div>
    );
  }

  // Get all available securities for the selected region
  // If no security is selected yet, select the first one
  if (!selectedSecurity && securities.length > 0) {
    setSelectedSecurity(securities[0].id);
  }

  // Find the selected security and benchmark
  const selectedSecurityData = securities.find((item: MarketItem) => item.id === selectedSecurity);
  const benchmarkData = securities.find((item: MarketItem) => item.id === benchmarkIndex);

  return (
    <div className="p-4" style={{ backgroundColor: colors.background, color: colors.text }}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="font-nav text-[18px] font-semibold [font-stretch:88%]">
            Índice relativo (RMI)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label htmlFor="region-select" className="block text-xs mb-1">
              Região
            </label>
            <Select
              value={selectedRegion}
              onValueChange={(value) =>
                setSelectedRegion(value as "americas" | "emea" | "asiaPacific")
              }
            >
              <SelectTrigger
                id="region-select"
                className="w-[160px] h-8 text-xs rounded-none border focus:ring-0 focus:ring-offset-0"
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                }}
              >
                <SelectValue placeholder="Escolha a região" />
              </SelectTrigger>
              <SelectContent
                className="rounded-none border text-xs"
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                }}
              >
                <SelectItem
                  value="americas"
                  className="rounded-none focus:bg-gi-paper-3 focus:text-gi-ink"
                >
                  Américas
                </SelectItem>
                <SelectItem
                  value="emea"
                  className="rounded-none focus:bg-gi-paper-3 focus:text-gi-ink"
                >
                  EMEA
                </SelectItem>
                <SelectItem
                  value="asiaPacific"
                  className="rounded-none focus:bg-gi-paper-3 focus:text-gi-ink"
                >
                  Ásia-Pacífico
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label htmlFor="security-select" className="block text-xs mb-1">
              Índice
            </label>
            <Select value={selectedSecurity} onValueChange={setSelectedSecurity}>
              <SelectTrigger
                id="security-select"
                className="w-[160px] h-8 text-xs rounded-none border focus:ring-0 focus:ring-offset-0"
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                }}
              >
                <SelectValue placeholder="Escolha o índice" />
              </SelectTrigger>
              <SelectContent
                className="rounded-none border text-xs max-h-[200px]"
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                }}
              >
                {securities.map((item: MarketItem) => (
                  <SelectItem
                    key={item.id}
                    value={item.id}
                    className="rounded-none focus:bg-gi-paper-3 focus:text-gi-ink"
                  >
                    {item.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label htmlFor="benchmark-select" className="block text-xs mb-1">
              Referência
            </label>
            <Select value={benchmarkIndex} onValueChange={setBenchmarkIndex}>
              <SelectTrigger
                id="benchmark-select"
                className="w-[160px] h-8 text-xs rounded-none border focus:ring-0 focus:ring-offset-0"
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                }}
              >
                <SelectValue placeholder="Escolha a referência" />
              </SelectTrigger>
              <SelectContent
                className="rounded-none border text-xs max-h-[200px]"
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                }}
              >
                {securities
                  .filter((item: MarketItem) => item.id !== selectedSecurity)
                  .map((item: MarketItem) => (
                    <SelectItem
                      key={item.id}
                      value={item.id}
                      className="rounded-none focus:bg-gi-paper-3 focus:text-gi-ink"
                    >
                      {item.id}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <Tabs defaultValue="chart" className="w-full">
        <TabsList
          className="mb-4 w-full flex h-8 rounded-none border-b border-gi-rule bg-transparent p-0 text-xs"
          style={{ borderColor: colors.border }}
        >
          <TabsTrigger
            value="chart"
            className="flex-1 rounded-none border-r data-[state=active]:bg-gi-int-soft data-[state=active]:text-gi-int data-[state=active]:shadow-none px-3 py-1 h-full ring-offset-0"
            style={{
              borderColor: colors.border,
              backgroundColor: colors.surface,
              color: colors.text,
            }}
          >
            Gráfico
          </TabsTrigger>
          <TabsTrigger
            value="table"
            className="flex-1 rounded-none border-r data-[state=active]:bg-gi-int-soft data-[state=active]:text-gi-int data-[state=active]:shadow-none px-3 py-1 h-full ring-offset-0"
            style={{
              borderColor: colors.border,
              backgroundColor: colors.surface,
              color: colors.text,
            }}
          >
            Tabela
          </TabsTrigger>
          <TabsTrigger
            value="analysis"
            className="flex-1 rounded-none data-[state=active]:bg-gi-int-soft data-[state=active]:text-gi-int data-[state=active]:shadow-none px-3 py-1 h-full ring-offset-0"
            style={{
              backgroundColor: colors.surface,
              color: colors.text,
            }}
          >
            Análise
          </TabsTrigger>
        </TabsList>

        <TabsContent value="chart" className="space-y-4">
          <RmiChart
            securityId={selectedSecurity}
            benchmarkId={benchmarkIndex}
            series={rmi.series}
            stats={rmi.stats}
            intraday={rmi.intraday}
            isLoading={rmi.isLoading}
            error={rmi.error}
            range={timeRange}
            onRangeChange={setTimeRange}
            height={380}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div
              className="p-4 border rounded-sm"
              style={{ borderColor: colors.border, backgroundColor: colors.surface }}
            >
              <h3 className="mb-2 text-sm font-bold">Índice</h3>
              {selectedSecurityData && (
                <table className="w-full text-xs tabular-nums">
                  <tbody>
                    <tr>
                      <td className="py-1 font-medium">Nome</td>
                      <td>{selectedSecurityData.id}</td>
                    </tr>
                    <tr>
                      <td className="py-1 font-medium">Valor</td>
                      <td>{formatNumber(selectedSecurityData.value, 2)}</td>
                    </tr>
                    <tr>
                      <td className="py-1 font-medium">Variação no dia</td>
                      <td
                        style={{
                          color:
                            selectedSecurityData.change >= 0 ? colors.positive : colors.negative,
                        }}
                      >
                        {formatNumber(selectedSecurityData.change, 2)} (
                        {formatNumber(selectedSecurityData.pctChange, 2)}%)
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1 font-medium">No ano</td>
                      <td>{formatNumber(selectedSecurityData.ytd, 2)}%</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>

            <div
              className="p-4 border rounded-sm"
              style={{ borderColor: colors.border, backgroundColor: colors.surface }}
            >
              <h3 className="mb-2 text-sm font-bold">Referência</h3>
              {benchmarkData && (
                <table className="w-full text-xs tabular-nums">
                  <tbody>
                    <tr>
                      <td className="py-1 font-medium">Nome</td>
                      <td>{benchmarkData?.id}</td>
                    </tr>
                    <tr>
                      <td className="py-1 font-medium">Valor</td>
                      <td>{formatNumber(benchmarkData?.value ?? 0, 2)}</td>
                    </tr>
                    <tr>
                      <td className="py-1 font-medium">Variação no dia</td>
                      <td
                        style={{
                          color: benchmarkData?.change >= 0 ? colors.positive : colors.negative,
                        }}
                      >
                        {formatNumber(benchmarkData?.change ?? 0, 2)} (
                        {formatNumber(benchmarkData?.pctChange ?? 0, 2)}
                        %)
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1 font-medium">No ano</td>
                      <td>{formatNumber(benchmarkData?.ytd ?? 0, 2)}%</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="table" className="space-y-4">
          <div
            className="p-4 border rounded-sm"
            style={{ borderColor: colors.border, backgroundColor: colors.surface }}
          >
            <h3 className="mb-1 text-sm font-bold">Histórico do RMI</h3>
            <p className="mb-4 text-xs text-gi-muted">
              {selectedSecurityData?.id} contra {benchmarkData?.id ?? "a referência"},{" "}
              {RANGE_LABEL[timeRange]}. Mais recentes primeiro.
            </p>
            {rmi.error ? (
              <p className="text-xs text-gi-muted">{rmi.error.message}</p>
            ) : rmi.isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <div className="max-h-[480px] overflow-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead className="sticky top-0 bg-gi-paper">
                    <tr className="border-b" style={{ borderColor: colors.border }}>
                      <th className="py-2 text-left font-normal text-gi-muted">Data</th>
                      <th className="py-2 text-right font-normal text-gi-muted">
                        {selectedSecurityData?.id}
                      </th>
                      <th className="py-2 text-right font-normal text-gi-muted">
                        {benchmarkData?.id ?? "Referência"}
                      </th>
                      <th className="py-2 text-right font-normal text-gi-muted">RMI</th>
                      <th className="py-2 text-right font-normal text-gi-muted">Variação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rmi.series
                      .map((p, i) => ({ p, prev: rmi.series[i - 1] }))
                      .reverse()
                      .slice(0, 60)
                      .map(({ p, prev }) => {
                        const change = prev ? p.rmi - prev.rmi : null;
                        return (
                          <tr key={p.t} className="border-b" style={{ borderColor: colors.border }}>
                            <td className="py-1.5">
                              {formatRmiTime(p.t, rmi.intraday, timeRange, true)}
                            </td>
                            <td className="py-1.5 text-right">{formatNumber(p.security, 2)}</td>
                            <td className="py-1.5 text-right">{formatNumber(p.benchmark, 2)}</td>
                            <td className="py-1.5 text-right font-semibold">
                              {formatNumber(p.rmi, 2)}
                            </td>
                            <td
                              className="py-1.5 text-right"
                              style={{
                                color:
                                  change == null || change === 0
                                    ? colors.textSecondary
                                    : change > 0
                                      ? colors.positive
                                      : colors.negative,
                              }}
                            >
                              {change == null
                                ? ""
                                : `${change > 0 ? "+" : ""}${formatNumber(change, 2)}`}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="analysis" className="space-y-4">
          <div
            className="p-4 border rounded-sm"
            style={{ borderColor: colors.border, backgroundColor: colors.surface }}
          >
            <h3 className="mb-1 text-sm font-bold">
              Leitura do período ({RANGE_LABEL[timeRange]})
            </h3>
            <p className="mb-4 text-xs text-gi-muted">
              Calculado com os fechamentos reais de {selectedSecurityData?.id} e {benchmarkData?.id}
              . Informação, não recomendação de investimento.
            </p>
            {!rmi.stats ? (
              <p className="text-xs text-gi-muted">
                {rmi.isLoading ? "Calculando…" : "Sem dados suficientes neste período."}
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                <li>
                  RMI em <span className="font-semibold">{formatNumber(rmi.stats.rmiEnd, 2)}</span>:{" "}
                  {selectedSecurityData?.id} rendeu{" "}
                  {formatNumber(Math.abs(rmi.stats.rmiEnd - 100), 2)}%{" "}
                  {rmi.stats.rmiEnd >= 100 ? "acima" : "abaixo"} de {benchmarkData?.id}.
                </li>
                <li>
                  Retorno: {selectedSecurityData?.id} {formatNumber(rmi.stats.securityReturn, 2)}%,{" "}
                  {benchmarkData?.id} {formatNumber(rmi.stats.benchmarkReturn, 2)}%.
                </li>
                <li>
                  Correlação dos retornos:{" "}
                  {rmi.stats.correlation == null
                    ? "poucos pontos para calcular neste período."
                    : `${formatNumber(rmi.stats.correlation, 2)} (${
                        Math.abs(rmi.stats.correlation) >= 0.7
                          ? "forte"
                          : Math.abs(rmi.stats.correlation) >= 0.4
                            ? "moderada"
                            : "fraca"
                      }).`}
                </li>
                <li>
                  Volatilidade anualizada:{" "}
                  {rmi.stats.securityVol == null || rmi.stats.benchmarkVol == null
                    ? "disponível nos períodos diários (1M em diante)."
                    : `${selectedSecurityData?.id} ${formatNumber(rmi.stats.securityVol, 1)}%, ${benchmarkData?.id} ${formatNumber(rmi.stats.benchmarkVol, 1)}%.`}
                </li>
              </ul>
            )}
          </div>

          {/* AI Market Analysis */}
          <AiMarketAnalysis
            selectedSecurity={selectedSecurityData}
            benchmarkSecurity={benchmarkData}
            colors={colors}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
