import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";

export function ErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useLanguage();
  return (
    <section role="alert" className="card-soft p-6 text-center">
      <TriangleAlert className="mx-auto size-12 text-gold" aria-hidden="true" />
      <h2 className="mt-3 text-2xl font-semibold">{t("common.errorTitle")}</h2>
      <p className="mt-2 text-lg text-muted-foreground">{message}</p>
      <Button type="button" size="xl" className="mt-6 w-full sm:w-auto" onClick={onRetry}>
        {t("common.retry")}
      </Button>
    </section>
  );
}
