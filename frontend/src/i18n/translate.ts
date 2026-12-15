import { en, type TranslationKey } from "./en";
import { luo } from "./luo";
import { sw } from "./sw";

export type Language = "sw" | "luo" | "en";

export const DEFAULT_LANGUAGE: Language = "sw";
export const LANGUAGE_STORAGE_KEY = "otenga.language";

export const LANGUAGES: { code: Language; label: string }[] = [
  { code: "sw", label: "Kiswahili" },
  { code: "luo", label: "Dholuo" },
  { code: "en", label: "English" },
];

const tables: Record<Language, Record<TranslationKey, string>> = { en, sw, luo };

export function isLanguage(value: unknown): value is Language {
  return value === "sw" || value === "luo" || value === "en";
}

export type TranslationVars = Record<string, string | number>;

export function translate(language: Language, key: TranslationKey, vars?: TranslationVars): string {
  let text: string = tables[language][key];
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

export type { TranslationKey };
