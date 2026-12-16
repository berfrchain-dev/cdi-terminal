"use client";

import { type History, type RmiRange, computeRmi, rmiStats } from "@/lib/rmi";
import { useQuery } from "@tanstack/react-query";

async function fetchHistory(id: string, range: RmiRange): Promise<History> {
  const params = new URLSearchParams({ id, range });
  const res = await fetch(`/api/history?${params}`, { credentials: "same-origin" });
  if (res.status === 401) {
    window.location.assign("/login");
    throw new Error("Sessão expirada");
  }
  if (!res.ok) throw new Error(`Falha ao carregar o histórico de ${id}: HTTP ${res.status}`);
  return res.json();
}

function useHistory(id: string | undefined, range: RmiRange) {
  return useQuery({
    queryKey: ["history", id, range],
    queryFn: () => fetchHistory(id as string, range),
    enabled: Boolean(id),
    // Intraday bars move every few minutes; daily closes once a day.
    staleTime: range === "1D" || range === "1W" ? 60_000 : 10 * 60_000,
    retry: 1,
  });
}

// Prices of the index and its benchmark over the range, paired into the RMI series.
export function useRmiData(
  securityId: string | undefined,
  benchmarkId: string | undefined,
  range: RmiRange
) {
  const security = useHistory(securityId, range);
  const benchmark = useHistory(benchmarkId, range);
  const series =
    security.data && benchmark.data ? computeRmi(security.data.points, benchmark.data.points) : [];
  const intraday = security.data?.intraday ?? (range === "1D" || range === "1W");
  return {
    series,
    stats: rmiStats(series, intraday),
    intraday,
    isLoading: security.isLoading || benchmark.isLoading,
    error: (security.error ?? benchmark.error) as Error | null,
  };
}
