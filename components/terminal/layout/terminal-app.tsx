"use client";

import { useAtom } from "jotai";
import { useCallback } from "react";
import {
  activeWatchlistAtom,
  addWatchlistAtom,
  closeConfirmModalAtom,
  confirmAndCloseModalAtom,
  confirmModalPropsAtom,
  isConfirmModalOpenAtom,
  isWatchlistOpenAtom,
  openConfirmModalAtom,
  watchlistsAtom,
} from "../atoms/terminal-ui";
import { defaultFilters, resetFiltersAtom, writableFiltersAtom } from "../atoms/terminal-ui";
import { ShortcutsHelp } from "../core/keyboard-shortcuts";
import { Watchlist } from "../core/watchlist";
import { useTerminalUI } from "../hooks";
import { useMarketDataQuery } from "../hooks";
import { TerminalFilterBar } from "../layout/terminal-filter-bar";
import { TerminalHeader } from "../layout/terminal-header";
import { TerminalLayout } from "../layout/terminal-layout";
import type { FilterState, MarketItem } from "../types";
import { BrasilFugaView } from "../views/brasil-fuga-view";
import { BrasilJurosView } from "../views/brasil-juros-view";
import MarketMoversView from "../views/market-movers-view";
import { MarketView } from "../views/market-view";
import NewsView from "../views/news-view";
import { PainelView } from "../views/painel-view";
import { RmiView } from "../views/rmi-view";
import VolatilityView from "../views/volatility-view";

export default function TerminalApp() {
  // Use our custom hooks for state management
  const {
    isDarkMode,
    error,
    setError,
    currentView,
    setCurrentView,
    isShortcutsHelpOpen,
    setIsShortcutsHelpOpen,
    handleThemeToggle,
    handlePainelView,
    handleMarketView,
    handleNewsView,
    handleMoversView,
    handleVolatilityView,
    handleRmiView,
    handleJurosView,
    handleFugaView,
    handleCancelClick,
    handleNewClick,
    handleBlancClick,
    handleHelpClick,
  } = useTerminalUI();

  // Use Jotai atoms for state management
  const [isWatchlistOpen, setIsWatchlistOpen] = useAtom(isWatchlistOpenAtom);
  const [watchlists, setWatchlists] = useAtom(watchlistsAtom);
  const [activeWatchlist, setActiveWatchlist] = useAtom(activeWatchlistAtom);
  const [filters, setFilters] = useAtom(writableFiltersAtom);
  const [, resetFilters] = useAtom(resetFiltersAtom);

  // Action atoms
  const [, addWatchlist] = useAtom(addWatchlistAtom);

  // Use our React Query hook for market data
  const { marketData: data, refreshData, toggleRealTimeUpdates, isLoading } = useMarketDataQuery();

  // Get all market indices for watchlist
  const allMarketIndices = useCallback(() => {
    const indices: string[] = [];
    if (data?.americas) {
      for (const item of data.americas) {
        indices.push(item.id);
      }
    }
    if (data?.emea) {
      for (const item of data.emea) {
        indices.push(item.id);
      }
    }
    if (data?.asiaPacific) {
      for (const item of data.asiaPacific) {
        indices.push(item.id);
      }
    }
    return indices;
  }, [data]);

  // View-only terminal: no operations to cancel or confirm. Sign-out ends the server session.
  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-Requested-With": "gi-terminal" },
      });
    } finally {
      window.location.assign("/login");
    }
  };

  // Handle NEW button for watchlist
  const handleNewWatchlist = () => {
    setIsWatchlistOpen(true);
  };

  // Resetting filters is harmless and instant, so it needs no confirmation.
  const handleResetFilters = () => {
    resetFilters();
  };

  // Handle back from specialized views
  const handleBackFromView = () => {
    setCurrentView("painel");
  };

  // Handle watchlist save
  const handleWatchlistSave = (watchlist: { name: string; indices: string[] }) => {
    addWatchlist(watchlist);
  };

  // Define keyboard shortcuts
  const shortcuts = [
    {
      key: "n",
      ctrlKey: true,
      action: handleNewWatchlist,
      description: "Nova watchlist",
    },
    {
      key: "b",
      ctrlKey: true,
      action: handleResetFilters,
      description: "Limpar filtros",
    },
    {
      key: "Escape",
      action: handleBackFromView,
      description: "Voltar ao Painel",
    },
    {
      key: "r",
      ctrlKey: true,
      action: refreshData,
      description: "Atualizar dados",
    },
    {
      key: "l",
      ctrlKey: true,
      action: toggleRealTimeUpdates,
      description: "Ligar/desligar atualização ao vivo",
    },
    {
      key: "1",
      action: handlePainelView,
      description: "Painel",
    },
    {
      key: "2",
      action: handleMarketView,
      description: "Índices globais",
    },
    {
      key: "3",
      action: handleNewsView,
      description: "Notícias",
    },
    {
      key: "4",
      action: handleMoversView,
      description: "Maiores altas e baixas",
    },
    {
      key: "7",
      action: handleVolatilityView,
      description: "Volatilidade (simulado)",
    },
    {
      key: "5",
      action: handleJurosView,
      description: "Juros no Brasil",
    },
    {
      key: "6",
      action: handleFugaView,
      description: "Fuga de capital (Brasil)",
    },
    {
      key: "?",
      action: handleHelpClick,
      description: "Atalhos de teclado",
    },
  ];

  // The header and its tabs stay on every screen; only the content below them changes.
  const renderView = () => {
    switch (currentView) {
      case "painel":
        return <PainelView />;
      case "news":
        return <NewsView isDarkMode={isDarkMode} onBack={handleBackFromView} />;
      case "movers":
        return (
          <MarketMoversView
            isDarkMode={isDarkMode}
            onBack={handleBackFromView}
            marketData={data}
            onRefresh={refreshData}
            isLoading={isLoading}
          />
        );
      case "volatility":
        return (
          <VolatilityView
            isDarkMode={isDarkMode}
            onBack={handleBackFromView}
            marketData={data}
            onRefresh={refreshData}
            isLoading={isLoading}
          />
        );
      case "juros":
        return <BrasilJurosView isDarkMode={isDarkMode} onBack={handleBackFromView} />;
      case "fuga":
        return <BrasilFugaView isDarkMode={isDarkMode} onBack={handleBackFromView} />;
      case "rmi":
        return <RmiView />;
      default:
        return (
          <>
            <TerminalFilterBar isDarkMode={isDarkMode} watchlists={watchlists} />
            <MarketView isDarkMode={isDarkMode} />
          </>
        );
    }
  };

  return (
    <TerminalLayout shortcuts={shortcuts}>
      <TerminalHeader
        isDarkMode={isDarkMode}
        currentView={currentView}
        onPainelClick={handlePainelView}
        onGlobalClick={handleMarketView}
        onLogoutClick={handleLogout}
        onNewClick={handleNewWatchlist}
        onBlancClick={handleResetFilters}
        onNewsClick={handleNewsView}
        onMoversClick={handleMoversView}
        onVolatilityClick={handleVolatilityView}
        onRmiClick={handleRmiView}
        onJurosClick={handleJurosView}
        onFugaClick={handleFugaView}
        onHelpClick={handleHelpClick}
        onThemeToggle={handleThemeToggle}
      />

      {renderView()}

      <Watchlist
        isOpen={isWatchlistOpen}
        onClose={() => setIsWatchlistOpen(false)}
        isDarkMode={isDarkMode}
        marketIndices={allMarketIndices()}
        onSave={handleWatchlistSave}
      />

      <ShortcutsHelp
        shortcuts={shortcuts}
        isOpen={isShortcutsHelpOpen}
        onClose={() => setIsShortcutsHelpOpen(false)}
        isDarkMode={isDarkMode}
      />
    </TerminalLayout>
  );
}
