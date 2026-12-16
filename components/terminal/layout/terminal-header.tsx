"use client";

import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  BarChart2,
  Database,
  Globe2,
  HelpCircle,
  Landmark,
  LayoutDashboard,
  LogOut,
  Moon,
  Newspaper,
  RefreshCw,
  Sun,
  TrendingUp,
  Wifi,
} from "lucide-react";
import { TerminalButton } from "../core/terminal-button";
import { GiLogo } from "../core/gi-logo";
import { useMarketDataQuery } from "../hooks";
import { terminalColors, cn } from "../lib/theme-config";

type TerminalHeaderProps = {
  isDarkMode: boolean;
  currentView: string;
  onPainelClick: () => void;
  onGlobalClick: () => void;
  onLogoutClick: () => void;
  onNewClick: () => void;
  onBlancClick: () => void;
  onNewsClick: () => void;
  onMoversClick: () => void;
  onVolatilityClick: () => void;
  onRmiClick: () => void;
  onJurosClick: () => void;
  onFugaClick: () => void;
  onHelpClick: () => void;
  onThemeToggle: () => void;
};

export function TerminalHeader({
  isDarkMode,
  currentView,
  onPainelClick,
  onGlobalClick,
  onLogoutClick,
  onNewClick,
  onBlancClick,
  onNewsClick,
  onMoversClick,
  onVolatilityClick,
  onRmiClick,
  onJurosClick,
  onFugaClick,
  onHelpClick,
  onThemeToggle,
}: TerminalHeaderProps) {
  const {
    isLoading,
    isRealTimeEnabled,
    isFromRedis,
    dataSource,
    lastUpdated,
    refreshData,
    toggleRealTimeUpdates,
  } = useMarketDataQuery();

  const colors = isDarkMode ? terminalColors.dark : terminalColors.light;

  // Calculate how fresh the data is
  const getDataFreshnessIndicator = () => {
    if (!lastUpdated) return null;

    const now = new Date();
    const diffSeconds = Math.floor((now.getTime() - lastUpdated.getTime()) / 1000);

    let color = "bg-gi-int"; // Fresh data (< 10 seconds)
    let pulseClass = "animate-pulse";

    if (diffSeconds > 60) {
      color = "bg-gi-negative"; // Stale data (> 60 seconds)
      pulseClass = "";
    } else if (diffSeconds > 30) {
      color = "bg-gi-warning"; // Aging data (30-60 seconds)
      pulseClass = "animate-pulse";
    } else if (diffSeconds > 10) {
      color = "bg-gi-int"; // Slightly aged data (10-30 seconds)
      pulseClass = "";
    }

    return (
      <div className="flex items-center gap-1">
        <div className={`h-2 w-2 rounded-full ${color} ${pulseClass}`} />
        <span className="text-xs text-gi-muted">{diffSeconds}s</span>
      </div>
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gi-rule bg-gi-paper px-3">
      <div className="flex items-center gap-2 py-2">
        <GiLogo />
        <span className="font-nav text-[16px] font-semibold tracking-tight text-gi-ink [font-stretch:88%]">
          Terminal
        </span>
      </div>

      {/* Screens as tabs. The open one carries the rosé underline (a brand mark, not data);
          the small number is its keyboard shortcut. Scrolls sideways on narrow screens. */}
      <nav
        aria-label="Telas"
        className="-mb-px order-3 flex w-full max-w-full items-stretch overflow-x-auto [scrollbar-width:none] md:order-none md:w-auto"
      >
        {[
          {
            id: "painel",
            label: "Painel",
            key: "1",
            icon: LayoutDashboard,
            onClick: onPainelClick,
          },
          { id: "market", label: "Global", key: "2", icon: Globe2, onClick: onGlobalClick },
          { id: "juros", label: "Juros", key: "5", icon: Landmark, onClick: onJurosClick },
          { id: "fuga", label: "Fuga", key: "6", icon: ArrowRightLeft, onClick: onFugaClick },
          { id: "news", label: "Notícias", key: "3", icon: Newspaper, onClick: onNewsClick },
          { id: "movers", label: "Movers", key: "4", icon: TrendingUp, onClick: onMoversClick },
          {
            id: "volatility",
            label: "Volatilidade",
            key: "7",
            icon: BarChart2,
            onClick: onVolatilityClick,
          },
          { id: "rmi", label: "RMI", key: "", icon: Activity, onClick: onRmiClick },
        ].map(({ id, label, key, icon: Icon, onClick }) => {
          const active = currentView === id;
          return (
            <button
              key={id}
              type="button"
              onClick={onClick}
              aria-current={active ? "page" : undefined}
              title={key ? `Tecla ${key}` : undefined}
              className={cn(
                "group relative flex h-12 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 font-nav text-[14px] font-semibold [font-stretch:88%]",
                "transition-colors [transition-duration:var(--dur-micro)] ease-out focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--color-focus)]",
                "after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t-[3px] after:bg-gi-brand after:opacity-0 after:transition-opacity",
                active
                  ? "text-gi-ink after:opacity-100"
                  : "text-gi-muted hover:text-gi-ink hover:after:bg-gi-rule-2 hover:after:opacity-100"
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
              {key && (
                <kbd className="font-sans text-[10px] font-normal text-gi-muted [font-stretch:100%]">
                  {key}
                </kbd>
              )}
            </button>
          );
        })}
      </nav>

      {currentView === "market" && (
        <div className="order-4 flex items-center gap-1.5 border-gi-rule md:order-none md:border-l md:pl-3">
          <TerminalButton color="default" onClick={onNewClick} title="Nova watchlist (Ctrl+N)">
            Nova lista
          </TerminalButton>
          <TerminalButton color="default" onClick={onBlancClick} title="Limpar filtros (Ctrl+B)">
            Limpar
          </TerminalButton>
        </div>
      )}

      <div className="order-2 ml-auto flex flex-wrap items-center gap-1.5 py-2 md:order-none">
        {/* Data Status */}
        <div className="mr-1 hidden items-center gap-2 text-xs md:flex">
          {isLoading ? (
            <RefreshCw className="h-3 w-3 animate-spin motion-reduce:animate-none" />
          ) : isRealTimeEnabled ? (
            <Wifi className="h-3 w-3 text-gi-int" />
          ) : isFromRedis || dataSource === "yahoo" ? (
            <Database className="h-3 w-3 text-gi-int" />
          ) : (
            <AlertTriangle className="h-3 w-3 text-gi-warning" />
          )}
          <span className={dataSource === "yahoo" ? "text-gi-int" : "text-gi-warning"}>
            {dataSource === "yahoo" ? "Ao vivo" : dataSource === "fallback" ? "Amostra" : "..."}
          </span>
          {getDataFreshnessIndicator()}
          {lastUpdated && (
            <span className="tabular-nums text-gi-muted">
              {lastUpdated.toLocaleTimeString("pt-BR")}
            </span>
          )}
        </div>
        <TerminalButton
          color="default"
          onClick={refreshData}
          disabled={isLoading}
          title="Atualizar agora"
        >
          <RefreshCw />
          <span className="sr-only sm:not-sr-only">Atualizar</span>
        </TerminalButton>
        <TerminalButton
          color={isRealTimeEnabled ? "accent" : "default"}
          onClick={toggleRealTimeUpdates}
          disabled={isLoading}
          aria-pressed={isRealTimeEnabled}
          title="Atualização automática da tabela global"
          className="hidden sm:inline-flex"
        >
          {isRealTimeEnabled ? "Pausar" : "Tempo real"}
        </TerminalButton>
        <TerminalButton
          color="default"
          onClick={onHelpClick}
          title="Atalhos (?)"
          aria-label="Ajuda"
        >
          <HelpCircle />
        </TerminalButton>
        <TerminalButton
          color="default"
          onClick={onThemeToggle}
          aria-label={isDarkMode ? "Tema claro" : "Tema escuro"}
          title={isDarkMode ? "Tema claro" : "Tema escuro"}
        >
          {isDarkMode ? <Sun /> : <Moon />}
        </TerminalButton>
        <TerminalButton color="default" onClick={onLogoutClick} title="Encerrar sessão">
          <LogOut />
          <span className="sr-only sm:not-sr-only">Sair</span>
        </TerminalButton>
      </div>
    </div>
  );
}
