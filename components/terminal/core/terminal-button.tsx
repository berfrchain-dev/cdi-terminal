import { Button } from "@/components/ui/button";
import type React from "react";
import { cn } from "../lib/theme-config";

interface TerminalButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  color?: "red" | "green" | "accent" | "default";
  className?: string;
}

// The color prop is kept for its callers, but read as a role in the Gi system:
// green = navigation (neutral), accent = featured or "on" (rosé), red = cancel or "off",
// default = quiet secondary.
export function TerminalButton({
  children,
  color = "default",
  className,
  ...props
}: TerminalButtonProps) {
  const colorClasses = {
    green:
      "bg-gi-paper-2 text-gi-ink shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-gi-paper-3 hover:text-gi-ink",
    accent: "bg-gi-int-soft text-gi-int hover:bg-gi-int-soft hover:text-gi-int hover:brightness-95",
    // Cancel and "off" read as ink, not red: red is reserved for prices that fell.
    red: "bg-transparent text-gi-ink shadow-[inset_0_0_0_1px_var(--color-rule-2)] hover:bg-gi-paper-2 hover:text-gi-ink",
    default:
      "bg-transparent text-gi-ink-2 shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-gi-paper-2 hover:text-gi-ink",
  };

  return (
    <Button
      variant="ghost"
      className={cn(
        // Identity face (Archivo, semi-condensed) for navigation; data stays on the system face.
        "h-8 gap-1.5 rounded-control px-3 py-0 font-nav text-[13px] font-semibold tracking-[0.02em] [font-stretch:88%] [&_svg]:size-3.5",
        "transition-[background-color,color,filter] [transition-duration:var(--dur-micro)] ease-out",
        "active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-40",
        "focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
        colorClasses[color],
        className
      )}
      {...props}
    >
      {children}
    </Button>
  );
}
