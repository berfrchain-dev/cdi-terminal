"use client";

import type { BrasilSnapshot } from "@/lib/brasil/types";
import { useQuery } from "@tanstack/react-query";

async function fetchBrasil(): Promise<BrasilSnapshot> {
  const res = await fetch("/api/brasil", { credentials: "same-origin" });
  if (res.status === 401) {
    // Session ended (idle timeout, password change): back to sign-in.
    window.location.assign("/login");
    throw new Error("Sessão expirada");
  }
  if (!res.ok) throw new Error(`Falha ao carregar dados do Brasil: HTTP ${res.status}`);
  return res.json();
}

// Official series update at most daily (balance of payments monthly), so 10 min is plenty.
// When a source was missing (BCB is slow right after a cold start), ask again every minute:
// the server keeps loading it in the background and the next snapshot usually has it.
export function useBrasilData() {
  return useQuery({
    queryKey: ["brasil-snapshot"],
    queryFn: fetchBrasil,
    staleTime: 5 * 60_000,
    refetchInterval: (query) => (query.state.data?.errors?.length ? 60_000 : 10 * 60_000),
    refetchOnWindowFocus: false,
    retry: 1,
  });
}
