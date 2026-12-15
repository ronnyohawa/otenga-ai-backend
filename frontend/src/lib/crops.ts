import type { TranslationKey } from "@/i18n/translate";

export type CropId =
  | "maize"
  | "beans"
  | "tomatoes"
  | "sorghum"
  | "cassava"
  | "rice"
  | "kale"
  | "other";

export const CROPS: { id: CropId; labelKey: TranslationKey; emoji: string }[] = [
  { id: "maize", labelKey: "crop.maize", emoji: "🌽" },
  { id: "beans", labelKey: "crop.beans", emoji: "🌱" },
  { id: "tomatoes", labelKey: "crop.tomatoes", emoji: "🍅" },
  { id: "sorghum", labelKey: "crop.sorghum", emoji: "🌾" },
  { id: "cassava", labelKey: "crop.cassava", emoji: "🍠" },
  { id: "rice", labelKey: "crop.rice", emoji: "🍚" },
  { id: "kale", labelKey: "crop.kale", emoji: "🥬" },
  { id: "other", labelKey: "crop.other", emoji: "🌿" },
];
