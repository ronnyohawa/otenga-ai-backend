import { Loader2, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import { errorMessage } from "@/lib/backend";

export function Loading({ label }: { label?: string }) {
  const { t } = useLanguage();
  return (
    <p role="status" className="flex items-center gap-2 py-4 text-base text-muted-foreground">
      <Loader2 className="size-5 animate-spin" aria-hidden="true" />
      {label ?? t("common.loading")}
    </p>
  );
}

/** A small inline error, for one card that failed while the rest of the page works. */
export function InlineError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useLanguage();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-status-problem/40 bg-status-problem/10 p-3 text-base"
    >
      <TriangleAlert className="size-5 shrink-0 text-status-problem" aria-hidden="true" />
      <span className="min-w-0 flex-1">{errorMessage(error)}</span>
      {onRetry ? (
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      ) : null}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-border p-4 text-base text-muted-foreground">
      {children}
    </p>
  );
}
