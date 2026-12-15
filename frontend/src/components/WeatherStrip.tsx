import { Cloud, CloudDrizzle, CloudRain, Sun } from "lucide-react";

import { useLanguage } from "@/i18n/LanguageContext";
import type { Weather } from "@/lib/api";
import { shortDayKey, toIsoDay, weatherKind, type WeatherKind } from "@/lib/weather";
import { cn } from "@/lib/utils";

const ICONS: Record<WeatherKind, typeof Sun> = {
  rain: CloudRain,
  showers: CloudDrizzle,
  cloudy: Cloud,
  sunny: Sun,
};

export function WeatherStrip({
  weather,
  highlightIndex,
}: {
  weather: Weather;
  /** Index of the recommended day to act, or -1 for none. */
  highlightIndex: number;
}) {
  const { t } = useLanguage();
  const today = toIsoDay(new Date());

  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="text-xl font-semibold">
        {t("weather.title", { place: weather.location_name })}
      </h2>
      <ul className="-mx-1 mt-4 grid auto-cols-[minmax(5.75rem,1fr)] grid-flow-col gap-2 overflow-x-auto px-1 pt-3 pb-2">
        {weather.days.slice(0, 7).map((day, index) => {
          const Icon = ICONS[weatherKind(day)];
          const best = index === highlightIndex;
          return (
            <li
              key={day.date}
              className={cn(
                "relative flex flex-col items-center gap-1 rounded-2xl border px-2 pt-4 pb-3 text-center",
                best ? "border-gold bg-gold-soft ring-2 ring-gold" : "border-sky/20 bg-sky-soft",
              )}
            >
              {best ? (
                <span className="absolute -top-3 rounded-full bg-gold px-2 py-0.5 text-xs font-bold whitespace-nowrap text-gold-foreground">
                  {t("weather.bestDay")}
                </span>
              ) : null}
              <span className="text-base font-bold">
                {day.date === today ? t("day.today") : t(shortDayKey(day.date))}
              </span>
              <Icon
                className={cn("size-8", weatherKind(day) === "sunny" ? "text-gold" : "text-sky")}
                aria-hidden="true"
              />
              <span className="text-base font-semibold text-sky-foreground">
                {day.rain_mm} mm
                <span className="sr-only"> {t("weather.rain")}</span>
              </span>
              <span className="text-sm text-muted-foreground">
                {Math.round(day.rain_chance)}%
                <span className="sr-only"> {t("weather.chance")}</span>
              </span>
              <span className="text-base font-semibold">
                <span className="sr-only">{t("weather.max")} </span>
                {Math.round(day.temp_max)}°C
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
