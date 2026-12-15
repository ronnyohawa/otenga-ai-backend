import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";

/** A labelled form field with an optional hint. */
export function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-base font-semibold">
        {label}
      </Label>
      {children}
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export const inputClass = "h-12 rounded-xl text-base";
export const selectClass =
  "h-12 w-full rounded-xl border border-input bg-card px-3 text-base focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden";
