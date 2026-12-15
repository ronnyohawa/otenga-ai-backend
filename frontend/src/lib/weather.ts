import { LANGUAGES, translate, type TranslationKey } from "@/i18n/translate";

import type { WeatherDay } from "./api";

/** Parses "YYYY-MM-DD" as a local date, so the weekday never shifts with the time zone. */
export function parseDay(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

export function toIsoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function shortDayKey(date: string): TranslationKey {
  return `day.${parseDay(date).getDay()}` as TranslationKey;
}

export function longDayKey(date: string): TranslationKey {
  return `dayLong.${parseDay(date).getDay()}` as TranslationKey;
}

export type WeatherKind = "rain" | "showers" | "cloudy" | "sunny";

export function weatherKind(day: WeatherDay): WeatherKind {
  if (day.rain_chance >= 70 || day.rain_mm >= 8) return "rain";
  if (day.rain_chance >= 45 || day.rain_mm >= 2) return "showers";
  if (day.rain_chance >= 25) return "cloudy";
  return "sunny";
}

/**
 * Finds which forecast day the API's free-text "best day to act" refers to, so the
 * weather strip can highlight it. Returns -1 when no day can be matched.
 */
export function findActionDayIndex(bestDay: string, days: WeatherDay[]): number {
  const text = bestDay.toLowerCase();
  if (!text.trim()) return -1;

  const byDate = days.findIndex((day) => text.includes(day.date));
  if (byDate !== -1) return byDate;

  for (const [index, day] of days.entries()) {
    const names = LANGUAGES.map(({ code }) => translate(code, longDayKey(day.date)).toLowerCase());
    if (names.some((name) => text.includes(name))) return index;
  }

  const mentions = (key: TranslationKey) =>
    LANGUAGES.some(({ code }) => text.includes(translate(code, key).toLowerCase()));
  if (mentions("day.tomorrow") && days.length > 1) return 1;
  if (mentions("day.today") && days.length > 0) return 0;
  return -1;
}
