import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// Helper function to conditionally join class names
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Gi palette. Every value points at a token in styles/tokens.css, so the light/dark
// switch happens in CSS (the .dark class on <body>) and both keys can share one map.
// The old names are kept because 21 components read them.
const giPalette = {
  background: "var(--color-paper)",
  surface: "var(--color-paper-2)",
  header: "var(--color-paper)",
  text: "var(--color-ink)",
  textSecondary: "var(--color-muted)",
  // "accent" is read by charts and active states, so it is the cool interactive blue;
  // the rosé brand colour is "brand" and belongs to the logo only.
  accent: "var(--color-interactive)",
  accentSoft: "var(--color-interactive-soft)",
  brand: "var(--color-brand)",
  border: "var(--color-rule)",
  positive: "var(--color-positive)",
  negative: "var(--color-negative)",
  warning: "var(--color-warning)",
  sparklineGray: "var(--color-chart-3)",
  chart1: "var(--color-chart-1)",
  chart2: "var(--color-chart-2)",
  chart3: "var(--color-chart-3)",
  chart4: "var(--color-chart-4)",
};

export const terminalColors = {
  dark: giPalette,
  light: giPalette,
};

// <canvas> cannot read var(); resolve a token to its current value at draw time.
export function resolveToken(value: string, element?: Element | null): string {
  const match = value.match(/^var\((--[\w-]+)\)$/);
  if (!match || typeof window === "undefined") return value;
  const resolved = getComputedStyle(element ?? document.body)
    .getPropertyValue(match[1])
    .trim();
  return resolved || value;
}
