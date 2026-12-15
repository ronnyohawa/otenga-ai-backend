import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type Tone = "healthy" | "watch" | "problem" | "neutral";

const TONES: Record<Tone, { pill: string; dot: string }> = {
  healthy: { pill: "border-status-healthy/50 bg-status-healthy/15", dot: "bg-status-healthy" },
  watch: { pill: "border-status-watch/60 bg-status-watch/20", dot: "bg-status-watch" },
  problem: { pill: "border-status-problem/50 bg-status-problem/15", dot: "bg-status-problem" },
  neutral: { pill: "border-border bg-muted", dot: "bg-muted-foreground" },
};

export function StatusPill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold text-foreground",
        TONES[tone].pill,
      )}
    >
      <span className={cn("size-2.5 shrink-0 rounded-full", TONES[tone].dot)} aria-hidden="true" />
      {children}
    </span>
  );
}
