import { useLanguage } from "@/i18n/LanguageContext";
import { CROPS, type CropId } from "@/lib/crops";
import { cn } from "@/lib/utils";

export function CropPicker({
  value,
  onChange,
}: {
  value: CropId | null;
  onChange: (crop: CropId) => void;
}) {
  const { t } = useLanguage();

  return (
    <div role="group" aria-label={t("crop.title")} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {CROPS.map(({ id, labelKey, emoji }) => {
        const selected = value === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(id)}
            className={cn(
              "flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-center text-base leading-tight font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
              selected
                ? "border-primary bg-secondary text-secondary-foreground"
                : "border-border bg-background hover:border-primary/50",
            )}
          >
            <span className="text-4xl leading-none" aria-hidden="true">
              {emoji}
            </span>
            {t(labelKey)}
          </button>
        );
      })}
    </div>
  );
}
