import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Gi tokens (styles/tokens.css). Prefer these in new code.
        gi: {
          paper: "var(--color-paper)",
          "paper-2": "var(--color-paper-2)",
          "paper-3": "var(--color-paper-3)",
          ink: "var(--color-ink)",
          "ink-2": "var(--color-ink-2)",
          muted: "var(--color-muted)",
          rule: "var(--color-rule)",
          "rule-2": "var(--color-rule-2)",
          // Brand only: logo, the open tab, the masthead mark. Never for data or a price move.
          rose: "var(--color-accent)",
          "rose-soft": "var(--color-accent-soft)",
          "rose-ink": "var(--color-accent-ink)",
          brand: "var(--color-brand)",
          // Interactive state, selection and the primary data series.
          int: "var(--color-interactive)",
          "int-soft": "var(--color-interactive-soft)",
          "int-ink": "var(--color-interactive-ink)",
          positive: "var(--color-positive)",
          "positive-soft": "var(--color-positive-soft)",
          negative: "var(--color-negative)",
          "negative-soft": "var(--color-negative-soft)",
          warning: "var(--color-warning)",
          // Dark aubergine panel: sign-in and the Painel masthead.
          panel: "var(--color-panel)",
          "panel-2": "var(--color-panel-2)",
          "panel-ink": "var(--color-panel-ink)",
          "panel-muted": "var(--color-panel-muted)",
          "panel-rule": "var(--color-panel-rule)",
          "panel-accent": "var(--color-panel-accent)",
        },
        background: "var(--background)",
        foreground: "var(--foreground)",
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        primary: {
          DEFAULT: "var(--primary)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",
        chart: {
          "1": "var(--chart-1)",
          "2": "var(--chart-2)",
          "3": "var(--chart-3)",
          "4": "var(--chart-4)",
          "5": "var(--chart-5)",
        },
        sidebar: {
          DEFAULT: "var(--color-paper-2)",
          foreground: "var(--color-ink)",
          primary: "var(--color-accent)",
          "primary-foreground": "var(--color-accent-ink)",
          accent: "var(--color-paper-3)",
          "accent-foreground": "var(--color-ink)",
          border: "var(--color-rule)",
          ring: "var(--color-focus)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        control: "var(--radius-control)",
        card: "var(--radius-card)",
        pill: "var(--radius-pill)",
      },
      fontFamily: {
        sans: ["var(--font-body)"],
        display: ["var(--font-display)"],
        nav: ["var(--font-nav)"],
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
export default config;
