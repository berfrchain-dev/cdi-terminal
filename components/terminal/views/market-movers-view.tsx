"use client";

import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ArrowDown, ArrowUp, Filter, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { TerminalButton } from "../core/terminal-button";
import { terminalColors } from "../lib/theme-config";
import { Sparkline } from "../ui/sparkline";

interface MarketIndex {
  id: string;
  num: string;
  rmi: string;
  value: number;
  change: number;
  pctChange: number;
  avat: number;
  time: string;
  ytd: number;
  ytdCur: number;
  sparkline1?: number[];
  sparkline2?: number[];
  twoDayData?: { date: string; value: number }[];
  region?: string;
}

interface MarketMoversViewProps {
  isDarkMode: boolean;
  onBack: () => void;
  marketData: {
    americas: MarketIndex[];
    emea: MarketIndex[];
    asiaPacific: MarketIndex[];
    lastUpdated?: string;
  };
  onRefresh: () => void;
  isLoading: boolean;
}

export default function MarketMoversView({
  isDarkMode,
  onBack,
  marketData,
  onRefresh,
  isLoading,
}: MarketMoversViewProps) {
  const [sortedIndices, setSortedIndices] = useState<MarketIndex[]>([]);
  const [filterType, setFilterType] = useState<"all" | "gainers" | "losers">("all");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [minMove, setMinMove] = useState<number>(0);
  const [showRegions, setShowRegions] = useState<Record<string, boolean>>({
    americas: true,
    emea: true,
    asiaPacific: true,
  });

  const colors = isDarkMode ? terminalColors.dark : terminalColors.light;

  // Process and sort market data
  useEffect(() => {
    // Combine all regions into a single array
    const allIndices: MarketIndex[] = [];

    if (marketData.americas) {
      for (const index of marketData.americas) {
        allIndices.push({ ...index, region: "Americas" });
      }
    }

    if (marketData.emea) {
      for (const index of marketData.emea) {
        allIndices.push({ ...index, region: "EMEA" });
      }
    }

    if (marketData.asiaPacific) {
      for (const index of marketData.asiaPacific) {
        allIndices.push({ ...index, region: "Asia/Pacific" });
      }
    }

    // Filter based on selected criteria
    const filtered = allIndices.filter((index) => {
      // Filter by region
      if (!showRegions[index.region?.toLowerCase() || ""]) {
        return false;
      }

      // Filter by movement type
      if (filterType === "gainers" && index.pctChange <= 0) {
        return false;
      }
      if (filterType === "losers" && index.pctChange >= 0) {
        return false;
      }

      // Filter by minimum movement
      return Math.abs(index.pctChange) >= minMove;
    });

    // Sort by percentage change
    filtered.sort((a, b) => {
      if (sortOrder === "desc") {
        return Math.abs(b.pctChange) - Math.abs(a.pctChange);
      }
      return Math.abs(a.pctChange) - Math.abs(b.pctChange);
    });

    setSortedIndices(filtered);
  }, [marketData, filterType, sortOrder, minMove, showRegions]);

  const handleFilterChange = (type: "all" | "gainers" | "losers") => {
    setFilterType(type);
  };

  const handleSortOrderChange = () => {
    setSortOrder(sortOrder === "desc" ? "asc" : "desc");
  };

  const handleMinMoveChange = (value: number) => {
    setMinMove(value);
  };

  const handleRegionToggle = (region: string) => {
    setShowRegions((prev) => ({
      ...prev,
      [region]: !prev[region],
    }));
  };

  // Get movement class based on percentage change
  const getMovementClass = (pctChange: number) => {
    const absChange = Math.abs(pctChange);
    if (absChange >= 3) return "font-bold text-lg";
    if (absChange >= 2) return "font-bold";
    if (absChange >= 1) return "font-semibold";
    return "";
  };

  return (
    <div className={"min-h-screen bg-gi-paper text-gi-ink"}>
      {/* Header */}
      <div className={"flex items-center gap-2 bg-gi-paper-2 px-2 py-1"}>
        <span className="font-nav text-[15px] font-semibold [font-stretch:88%]">
          Maiores altas e baixas
        </span>
        <div className="ml-auto flex items-center gap-2">
          <TerminalButton
            color={filterType === "all" ? "accent" : "default"}
            onClick={() => handleFilterChange("all")}
          >
            Todos
          </TerminalButton>
          <TerminalButton
            color={filterType === "gainers" ? "green" : "default"}
            onClick={() => handleFilterChange("gainers")}
          >
            Altas
          </TerminalButton>
          <TerminalButton
            color={filterType === "losers" ? "red" : "default"}
            onClick={() => handleFilterChange("losers")}
          >
            Baixas
          </TerminalButton>
          <TerminalButton color="default" onClick={handleSortOrderChange}>
            {sortOrder === "desc" ? (
              <ArrowDown className="h-3 w-3 mr-1" />
            ) : (
              <ArrowUp className="h-3 w-3 mr-1" />
            )}
            Ordenar
          </TerminalButton>
          <TerminalButton color="accent" onClick={onRefresh} disabled={isLoading}>
            {isLoading ? <RefreshCw className="h-3 w-3 animate-spin" /> : "Atualizar"}
          </TerminalButton>
        </div>
      </div>

      {/* Filter Bar */}
      <div
        className={
          "flex flex-wrap items-center gap-2 bg-gi-paper-2 px-2 py-1 text-gi-int text-xs sm:text-sm"
        }
      >
        <span>Regions:</span>
        <div className="flex items-center gap-1">
          <Checkbox
            id="americas"
            checked={showRegions.americas}
            onCheckedChange={() => handleRegionToggle("americas")}
            className="h-3 w-3 rounded-none border-gi-rule-2 data-[state=checked]:border-gi-int data-[state=checked]:bg-gi-int data-[state=checked]:text-gi-int-ink"
          />
          <label htmlFor="americas">Americas</label>
        </div>
        <div className="flex items-center gap-1">
          <Checkbox
            id="emea"
            checked={showRegions.emea}
            onCheckedChange={() => handleRegionToggle("emea")}
            className="h-3 w-3 rounded-none border-gi-rule-2 data-[state=checked]:border-gi-int data-[state=checked]:bg-gi-int data-[state=checked]:text-gi-int-ink"
          />
          <label htmlFor="emea">EMEA</label>
        </div>
        <div className="flex items-center gap-1">
          <Checkbox
            id="asiaPacific"
            checked={showRegions.asiaPacific}
            onCheckedChange={() => handleRegionToggle("asiaPacific")}
            className="h-3 w-3 rounded-none border-gi-rule-2 data-[state=checked]:border-gi-int data-[state=checked]:bg-gi-int data-[state=checked]:text-gi-int-ink"
          />
          <label htmlFor="asiaPacific">Asia/Pacific</label>
        </div>

        <span className="ml-4">Min % Move:</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <TerminalButton color="accent" className="flex items-center gap-1">
              <Filter className="h-3 w-3 mr-1" />
              {minMove}%
            </TerminalButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="text-xs">
            <DropdownMenuItem onClick={() => handleMinMoveChange(0)}>0%</DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleMinMoveChange(0.5)}>0.5%</DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleMinMoveChange(1)}>1%</DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleMinMoveChange(2)}>2%</DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleMinMoveChange(3)}>3%</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Main Content */}
      <div className="overflow-x-auto">
        <Table className="w-full border-separate border-spacing-0">
          <TableHeader>
            <TableRow className={"bg-gi-paper-2"}>
              <TableHead className="px-2 py-1 text-left font-bold">Market</TableHead>
              <TableHead className="px-2 py-1 text-center">Region</TableHead>
              <TableHead className={"px-2 py-1 text-center bg-gi-paper-2"}>2Day</TableHead>
              <TableHead className="px-2 py-1 text-right">Value</TableHead>
              <TableHead className="px-2 py-1 text-right">Net Chg</TableHead>
              <TableHead className="px-2 py-1 text-right">%Chg</TableHead>
              <TableHead className="px-2 py-1 text-right hidden sm:table-cell">Time</TableHead>
              <TableHead className="px-2 py-1 text-right hidden md:table-cell">%Ytd</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedIndices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-4">
                  No indices match the current filter criteria
                </TableCell>
              </TableRow>
            ) : (
              sortedIndices.map((item, index) => (
                <TableRow
                  key={`${item.id}-${index}`}
                  className={`border-b border-gi-rule ${
                    item.pctChange > 0
                      ? "bg-[color-mix(in_oklab,var(--color-positive)_8%,transparent)]"
                      : item.pctChange < 0
                        ? "bg-[color-mix(in_oklab,var(--color-negative)_8%,transparent)]"
                        : ""
                  }`}
                >
                  <TableCell className="px-2 py-1">
                    <div className="flex items-center gap-2">
                      <span className={"text-gi-muted text-xs"}>{item.num}</span>
                      <span className={"text-gi-int text-xs"}>{item.id}</span>
                    </div>
                  </TableCell>
                  <TableCell className="px-2 py-1 text-center text-xs">{item.region}</TableCell>
                  <TableCell className={"px-2 py-1 w-[100px] bg-gi-paper-2"}>
                    <div className="flex justify-center">
                      <Sparkline
                        data1={item.sparkline1 || [0.5, 0.6, 0.4, 0.7, 0.5, 0.8, 0.6, 0.7]}
                        data2={item.sparkline2 || [0.7, 0.5, 0.8, 0.6, 0.9, 0.7, 1.0, 0.8]}
                        width={80}
                        height={20}
                        color1={colors.sparklineGray}
                        color2={item.change > 0 ? colors.positive : colors.negative}
                        isRealData={!!item.twoDayData}
                      />
                    </div>
                  </TableCell>
                  <TableCell className={"px-2 py-1 text-right text-gi-ink text-xs"}>
                    {typeof item.value === "number" ? item.value.toFixed(2) : "N/A"}
                  </TableCell>
                  <TableCell
                    className={`px-2 py-1 text-right text-xs ${
                      item.change > 0 ? "text-gi-positive" : "text-gi-negative"
                    }`}
                  >
                    {typeof item.change === "number"
                      ? (item.change > 0 ? "+" : "") + item.change.toFixed(2)
                      : "N/A"}
                  </TableCell>
                  <TableCell
                    className={`px-2 py-1 text-right text-xs ${
                      item.pctChange > 0 ? "text-gi-positive" : "text-gi-negative"
                    } ${getMovementClass(item.pctChange)}`}
                  >
                    {typeof item.pctChange === "number"
                      ? `${item.pctChange > 0 ? "+" : ""}${item.pctChange.toFixed(2)}%`
                      : "N/A"}
                  </TableCell>
                  <TableCell
                    className={"px-2 py-1 text-right text-gi-ink text-xs hidden sm:table-cell"}
                  >
                    {item.time || "N/A"}
                  </TableCell>
                  <TableCell
                    className={`px-2 py-1 text-right text-xs ${
                      item.ytd > 0 ? "text-gi-positive" : "text-gi-negative"
                    } hidden md:table-cell`}
                  >
                    {typeof item.ytd === "number" ? `${item.ytd.toFixed(2)}%` : "N/A"}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
