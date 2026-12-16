"use client";

import { useMarketDataQuery } from "../hooks";
import { terminalColors } from "../lib/theme-config";
import { MarketTable } from "../ui";
import { GeneralMarketAnalysis } from "../ui/general-market-analysis";

type MarketViewProps = {
  isDarkMode: boolean;
};

export function MarketView({ isDarkMode }: MarketViewProps) {
  const { marketData: data, isLoading, error } = useMarketDataQuery();
  const colors = isDarkMode ? terminalColors.dark : terminalColors.light;

  if (isLoading) {
    return (
      <div className="p-8 flex justify-center items-center">
        <div className="animate-pulse text-center">
          <p className="text-lg">Loading market data…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8 text-center">
        <p className="text-gi-negative">Error loading market data</p>
        <p className="text-sm mt-2">{error instanceof Error ? error.message : "Unknown error"}</p>
      </div>
    );
  }

  return (
    <div>
      {/* On narrow screens the right edge fades to signal that the table scrolls sideways. */}
      <div className="overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)] lg:[mask-image:none]">
        <MarketTable data={data} isDarkMode={isDarkMode} />
      </div>

      {/* AI Market Analysis for general market data */}
      <div className="px-4 pb-6">
        <GeneralMarketAnalysis marketData={data} colors={colors} />
      </div>
    </div>
  );
}
