"use client";

import type { Painel } from "@/lib/painel/types";
import { useQuery } from "@tanstack/react-query";

async function fetchPainel(): Promise<Painel> {
  const res = await fetch("/api/painel", { credentials: "same-origin" });
  if (res.status === 401) {
    // Session ended (idle timeout, password change): back to sign-in.
    window.location.assign("/login");
    throw new Error("Sessão expirada");
  }
  if (!res.ok) throw new Error(`Falha ao carregar o painel: HTTP ${res.status}`);
  return res.json();
}

// Quotes move every minute; the API caches 60 s, so polling faster buys nothing.
export function usePainelData() {
  return useQuery({
    queryKey: ["painel"],
    queryFn: fetchPainel,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
}
