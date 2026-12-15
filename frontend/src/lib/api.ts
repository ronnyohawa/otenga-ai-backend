// The pitch-demo screens (Diagnose, Field view, weather strip) call these functions.
// Each returns { data, demo }: live answers from the Otenga backend when possible, otherwise
// mock data, so the demo never breaks. `demo: true` tells the page to show the badge.
//
// Live mapping onto the backend (see src/lib/backend.ts for the full client):
// - getWeather   -> GET /api/climate/forecast (needs a login)
// - diagnoseCrop -> upload the photo to the farm, run the farm AI analysis, map the report
//                   (needs a login and a farm)
// - analyseDroneImage -> demo only for now (the backend has no field-image endpoint yet)
import type { Language } from "@/i18n/translate";

import { getApiBaseUrl } from "./apiBase";
import {
  api,
  getToken,
  waitForAnalysis,
  type Analysis,
  type Forecast,
  type ReportStatus,
} from "./backend";
import { CROPS, type CropId } from "./crops";
import { mockDiagnose, mockDrone, mockWeather } from "./mockData";

export { getApiBaseUrl };

export type Level = "low" | "medium" | "high";
export type Severity = "none" | Level;
export type ZoneStatus = "healthy" | "watch" | "problem";

export interface WeatherDay {
  date: string; // YYYY-MM-DD
  rain_mm: number;
  rain_chance: number;
  temp_max: number;
  temp_min: number;
  wind_max_kmh: number;
}

export interface Weather {
  location_name: string;
  days: WeatherDay[];
}

export interface DiagnoseResponse {
  issue_found: boolean;
  diagnosis: string;
  confidence: Level;
  severity: Severity;
  needs_better_photo: boolean;
  action: string;
  best_day_to_act: string;
  weather_reasoning: string;
  farmer_message: string;
  weather: Weather;
  /** Set for live answers: the full farm analysis this diagnosis came from. */
  farm_id?: string;
  analysis_id?: string;
}

export interface DroneZone {
  zone: string;
  score: number;
  status: ZoneStatus;
}

export interface ZoneAdvice {
  zone: string;
  advice: string;
}

export interface DroneResponse {
  heatmap_png_base64: string;
  field_score: number; // 0-100, higher is healthier
  zones: DroneZone[];
  summary: string;
  zone_advice: ZoneAdvice[];
  farmer_message: string;
  weather: Weather;
}

export interface AnalyseInput {
  image: Blob;
  crop: string;
  lat: number;
  lon: number;
  language: Language;
  /** The signed-in farmer's farm to analyse. Without it, Diagnose runs in demo mode. */
  farmId?: string;
  /** Shown as the weather strip's place name. */
  placeName?: string;
}

/** `demo` is true when the data is mock data rather than a live backend answer. */
export interface ApiResult<T> {
  data: T;
  demo: boolean;
}

const MOCK_DELAY_MS = import.meta.env["MODE"] === "test" ? 0 : 1800;

function mockDelay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
}

function canGoLive(): boolean {
  return getApiBaseUrl() !== null && getToken() !== null;
}

// ---------- Weather ----------

/** The backend forecast in the weather strip's shape. */
export function forecastToWeather(forecast: Forecast, placeName: string): Weather {
  return {
    location_name: placeName,
    days: forecast.days.map((d) => ({
      date: d.date,
      rain_mm: Math.round((d.precipitation_mm ?? 0) * 10) / 10,
      rain_chance: d.precipitation_probability_pct ?? 0,
      temp_max: d.temp_max_c,
      temp_min: d.temp_min_c,
      wind_max_kmh: d.wind_speed_max_kmh,
    })),
  };
}

async function liveWeather(lat: number, lon: number, placeName?: string): Promise<Weather> {
  return forecastToWeather(
    await api.forecast(lat, lon, 7),
    placeName ?? `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
  );
}

export async function getWeather(
  lat: number,
  lon: number,
  placeName?: string,
): Promise<ApiResult<Weather>> {
  if (canGoLive()) {
    try {
      return { data: await liveWeather(lat, lon, placeName), demo: false };
    } catch (error) {
      console.warn("Otenga forecast failed; using demo data.", error);
    }
  }
  return { data: mockWeather(lat, lon), demo: true };
}

// ---------- Diagnose (via the farm AI analysis) ----------

const LANGUAGE_NAMES: Record<Language, string> = { sw: "Kiswahili", luo: "Dholuo", en: "English" };

function cropName(crop: string): string {
  const known = CROPS.find((c) => c.id === (crop as CropId));
  return known && known.id !== "other"
    ? known.id === "kale"
      ? "kale (sukuma wiki)"
      : known.id
    : "crop";
}

export function diagnoseQuestion(crop: string, language: Language): string {
  return (
    `I just sent a close-up photo of my ${cropName(crop)} (the latest farmer photo). ` +
    "What is wrong with it, how serious is it, what should I do and on which day, given the weather? " +
    `Answer in ${LANGUAGE_NAMES[language]}, including the headline, actions and SMS text.`
  );
}

const SEVERITY_BY_STATUS: Record<ReportStatus, Severity> = {
  good: "none",
  watch: "medium",
  action_needed: "high",
};

/** Turn a finished farm analysis into the Diagnose screen's answer. */
export function analysisToDiagnosis(analysis: Analysis, weather: Weather): DiagnoseResponse {
  const report = analysis.report;
  if (!report) throw new Error(analysis.error ?? "The analysis did not produce a report");
  const problem =
    report.sections.find(
      (s) => (s.topic === "pests_diseases" || s.topic === "crop_health") && s.status !== "good",
    ) ?? report.sections.find((s) => s.topic === "crop_health");
  const first = report.actions[0];
  return {
    issue_found: report.overall_status !== "good",
    diagnosis: problem?.title ?? report.headline,
    confidence: "medium",
    severity: SEVERITY_BY_STATUS[report.overall_status] ?? "medium",
    needs_better_photo: false,
    action: first?.action ?? report.answer ?? report.summary,
    best_day_to_act: first?.when ?? "",
    weather_reasoning: first?.why ?? report.summary,
    farmer_message: report.sms_text || report.headline,
    weather,
    farm_id: analysis.farm_id,
    analysis_id: analysis.id,
  };
}

async function liveDiagnose(input: AnalyseInput & { farmId: string }): Promise<DiagnoseResponse> {
  const today = new Date().toISOString().slice(0, 10);
  await api.uploadFile(
    input.farmId,
    input.image,
    "diagnose.jpg",
    `Photo of ${cropName(input.crop)} for diagnosis`,
    today,
  );
  const started = await api.startAnalysis(
    input.farmId,
    diagnoseQuestion(input.crop, input.language),
  );
  const [analysis, weather] = await Promise.all([
    waitForAnalysis(input.farmId, started.id),
    liveWeather(input.lat, input.lon, input.placeName).catch(() =>
      mockWeather(input.lat, input.lon),
    ),
  ]);
  if (analysis.status !== "completed") throw new Error(analysis.error ?? "The analysis failed");
  return analysisToDiagnosis(analysis, weather);
}

export async function diagnoseCrop(input: AnalyseInput): Promise<ApiResult<DiagnoseResponse>> {
  if (input.farmId && canGoLive()) {
    // Live errors are shown to the signed-in farmer rather than hidden behind demo data.
    return { data: await liveDiagnose({ ...input, farmId: input.farmId }), demo: false };
  }
  await mockDelay();
  return { data: mockDiagnose(input), demo: true };
}

// ---------- Field view (demo only) ----------

export async function analyseDroneImage(input: AnalyseInput): Promise<ApiResult<DroneResponse>> {
  await mockDelay();
  return { data: mockDrone(input), demo: true };
}
