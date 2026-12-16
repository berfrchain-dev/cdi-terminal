"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { TerminalButton } from "../core/terminal-button";
import { terminalColors } from "../lib/theme-config";

interface NewsItem {
  title: string;
  url: string;
  source: string;
  publishedAt: string | null;
}

interface NewsViewProps {
  isDarkMode: boolean;
  onBack: () => void;
}

const QUICK_TOPICS = [
  "mercado financeiro Brasil",
  "fuga de capital Brasil",
  "investidor estrangeiro B3",
  "Selic Copom",
  "dólar câmbio real",
  "risco fiscal Brasil",
];

export default function NewsView({ isDarkMode, onBack }: NewsViewProps) {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState(QUICK_TOPICS[0]);

  const colors = isDarkMode ? terminalColors.dark : terminalColors.light;

  const fetchNews = useCallback(async (query: string) => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await fetch(`/api/news?q=${encodeURIComponent(query)}`);
      const body = (await res.json()) as { items: NewsItem[]; error?: string; stale?: boolean };
      setNews(body.items ?? []);
      if (body.error) setError(`Não foi possível buscar notícias agora (${body.error}).`);
      else if (body.stale) setError("Fonte indisponível: mostrando a última busca salva.");
    } catch {
      setError("Falha ao buscar notícias.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial fetch only; later searches are explicit.
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on mount
  useEffect(() => {
    fetchNews(searchTerm);
  }, []);

  const runSearch = (query: string) => {
    setSearchTerm(query);
    fetchNews(query);
  };

  return (
    <div
      className="min-h-screen"
      style={{ backgroundColor: colors.background, color: colors.text }}
    >
      {/* Header */}
      <div
        className="flex flex-wrap items-center gap-2 px-2 py-1"
        style={{ backgroundColor: colors.surface }}
      >
        <span className="font-nav text-[15px] font-semibold [font-stretch:88%]">
          Notícias dos últimos 7 dias
        </span>
        <form
          className="ml-auto flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            fetchNews(searchTerm);
          }}
        >
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="px-2 py-1 text-xs rounded-none border"
            style={{ backgroundColor: colors.background, borderColor: colors.border }}
            placeholder="Buscar notícias..."
          />
          <TerminalButton color="accent" type="submit" disabled={isLoading}>
            {isLoading ? <RefreshCw className="h-3 w-3 animate-spin" /> : "Buscar"}
          </TerminalButton>
        </form>
      </div>

      <div className="flex flex-wrap gap-1 px-2 py-1">
        {QUICK_TOPICS.map((topic) => (
          <TerminalButton
            key={topic}
            color={topic === searchTerm ? "accent" : "default"}
            onClick={() => runSearch(topic)}
          >
            {topic}
          </TerminalButton>
        ))}
      </div>

      {/* News Content */}
      <div className="p-2">
        {error && (
          <div className="mb-4 p-2 rounded-control bg-gi-negative text-gi-paper text-xs">
            {error}
          </div>
        )}
        {news.length === 0 && !isLoading ? (
          <div className="text-center py-8">Nenhuma notícia encontrada</div>
        ) : (
          <div className="space-y-2">
            {news.map((item) => (
              <a
                key={item.url}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block p-3 border hover:opacity-80"
                style={{ borderColor: colors.border, backgroundColor: colors.surface }}
              >
                <div className="flex justify-between items-start gap-2 mb-1">
                  <h3 className="text-sm font-bold" style={{ color: colors.accent }}>
                    {item.title}
                  </h3>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </div>
                <div
                  className="flex justify-between text-xs"
                  style={{ color: colors.textSecondary }}
                >
                  <span>{item.source}</span>
                  <span>
                    {item.publishedAt ? new Date(item.publishedAt).toLocaleString("pt-BR") : ""}
                  </span>
                </div>
              </a>
            ))}
          </div>
        )}
        <p className="mt-4 text-[10px]" style={{ color: colors.textSecondary }}>
          Fonte: Google Notícias (RSS). Uso pessoal e não comercial, conforme os termos do feed.
        </p>
      </div>
    </div>
  );
}
