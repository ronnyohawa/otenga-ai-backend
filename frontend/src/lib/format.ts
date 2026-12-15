import type { Language } from "@/i18n/translate";

const LOCALES: Record<Language, string> = { en: "en-KE", sw: "sw-KE", luo: "en-KE" };

/** "15 Dec 2026" */
export function formatDate(value: string | null | undefined, language: Language): string {
  if (!value) return "";
  const date = value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(LOCALES[language], {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** "15 Dec, 14:05" */
export function formatDateTime(value: string | null | undefined, language: Language): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(LOCALES[language], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function round(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  return String(Math.round(value * 10 ** digits) / 10 ** digits);
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Empty form fields become null; numbers are parsed. */
export function numOrNull(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
export function strOrNull(value: string): string | null {
  return value.trim() === "" ? null : value.trim();
}
