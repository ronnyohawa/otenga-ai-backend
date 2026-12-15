import { FlaskConical } from "lucide-react";

import { useLanguage } from "@/i18n/LanguageContext";

export function DemoBadge() {
  const { t } = useLanguage();
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-gold bg-gold-soft px-3 py-1 font-semibold text-gold-foreground">
        <FlaskConical className="size-4" aria-hidden="true" />
        {t("common.demoMode")}
      </span>
      {t("common.demoModeHint")}
    </p>
  );
}
