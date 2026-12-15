// All calls to the Otenga backend (a separate Python FastAPI service) live here.
// When VITE_API_URL is missing or a request fails, every function falls back to
// mock data so the demo always works; `demo: true` tells the page to show the badge.
import type { Language } from "@/i18n/translate";

import { mockDiagnose, mockDrone, mockWeather } from "./mockData";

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
}

/** `demo` is true when the data is mock data rather than a live backend answer. */
export interface ApiResult<T> {
  data: T;
  demo: boolean;
}

const MOCK_DELAY_MS = import.meta.env["MODE"] === "test" ? 0 : 1800;

export function getApiBaseUrl(): string | null {
  const value: unknown = import.meta.env["VITE_API_URL"];
  if (typeof value !== "string" || value.trim() === "") return null;
  return value.trim().replace(/\/+$/, "");
}

function mockDelay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasWeather(value: Record<string, unknown>): boolean {
  const weather = value["weather"];
  return isRecord(weather) && Array.isArray(weather["days"]);
}

function isWeather(value: unknown): value is Weather {
  return isRecord(value) && Array.isArray(value["days"]);
}

function isDiagnoseResponse(value: unknown): value is DiagnoseResponse {
  return isRecord(value) && typeof value["diagnosis"] === "string" && hasWeather(value);
}

function isDroneResponse(value: unknown): value is DroneResponse {
  return isRecord(value) && Array.isArray(value["zones"]) && hasWeather(value);
}

async function requestJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return response.json();
}

function toFormData(input: AnalyseInput): FormData {
  const form = new FormData();
  form.append("image", input.image, "photo.jpg");
  form.append("crop", input.crop);
  form.append("lat", String(input.lat));
  form.append("lon", String(input.lon));
  form.append("language", input.language);
  return form;
}

async function live<T>(
  load: (baseUrl: string) => Promise<unknown>,
  isValid: (value: unknown) => value is T,
): Promise<T | null> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return null;
  try {
    const value = await load(baseUrl);
    if (isValid(value)) return value;
    console.warn("Otenga API returned an unexpected response; using demo data.");
  } catch (error) {
    console.warn("Otenga API request failed; using demo data.", error);
  }
  return null;
}

export async function diagnoseCrop(input: AnalyseInput): Promise<ApiResult<DiagnoseResponse>> {
  const data = await live(
    (baseUrl) =>
      requestJson(`${baseUrl}/api/diagnose`, { method: "POST", body: toFormData(input) }),
    isDiagnoseResponse,
  );
  if (data) return { data, demo: false };
  await mockDelay();
  return { data: mockDiagnose(input), demo: true };
}

export async function analyseDroneImage(input: AnalyseInput): Promise<ApiResult<DroneResponse>> {
  const data = await live(
    (baseUrl) => requestJson(`${baseUrl}/api/drone`, { method: "POST", body: toFormData(input) }),
    isDroneResponse,
  );
  if (data) return { data, demo: false };
  await mockDelay();
  return { data: mockDrone(input), demo: true };
}

export async function getWeather(lat: number, lon: number): Promise<ApiResult<Weather>> {
  const data = await live(
    (baseUrl) => requestJson(`${baseUrl}/api/weather?lat=${lat}&lon=${lon}`),
    isWeather,
  );
  if (data) return { data, demo: false };
  return { data: mockWeather(lat, lon), demo: true };
}
