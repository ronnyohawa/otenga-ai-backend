// Typed client for the Otenga AI FastAPI backend (the `app/` folder of this repository).
// Every call goes through `request`, which adds the login token and turns error responses
// into an ApiError with a readable message. Base URL: VITE_API_URL (see getApiBaseUrl).
import { getApiBaseUrl } from "./apiBase";

const TOKEN_KEY = "otenga.token";

// ---------- Token storage ----------

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage blocked: the user stays logged in until the page reloads.
  }
}

// ---------- Errors ----------

export class ApiError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

/** FastAPI returns `detail` as a string, a list of field errors, or an object with a message. */
function detailMessage(detail: unknown, status: number): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) =>
        typeof d === "object" && d && "msg" in d ? String((d as { msg: unknown }).msg) : String(d),
      )
      .map((m) => m.replace(/^Value error, /, ""))
      .join(" ");
  }
  if (detail && typeof detail === "object" && "message" in detail) {
    return String((detail as { message: unknown }).message);
  }
  return `Request failed (${status})`;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

// ---------- Core request ----------

interface RequestOptions {
  method?: string;
  json?: unknown;
  form?: FormData;
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Send the login token (default true). */
  auth?: boolean;
  /** How to read the body: json (default), blob, or raw Response. */
  as?: "json" | "blob" | "response";
  signal?: AbortSignal;
}

function baseUrl(): string {
  const url = getApiBaseUrl();
  if (!url)
    throw new ApiError(0, "VITE_API_URL is not set, so the app can't reach the Otenga backend.");
  return url;
}

export function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = new URL(baseUrl() + path);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "")
      url.searchParams.set(key, String(value));
  }
  return url.toString();
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = options.auth === false ? null : getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  } else if (options.form) {
    body = options.form; // the browser sets the multipart boundary
  }
  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? (body ? "POST" : "GET"),
      headers,
      body: body ?? null,
      signal: options.signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "Can't reach the Otenga server. Check your connection and try again.");
  }
  if (response.status === 401 && token) {
    setToken(null);
    window.dispatchEvent(new Event("otenga:logout"));
  }
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);
    const detail =
      data && typeof data === "object" && "detail" in data
        ? (data as { detail: unknown }).detail
        : data;
    throw new ApiError(response.status, detailMessage(detail, response.status), detail);
  }
  if (options.as === "response") return response as T;
  if (options.as === "blob") return (await response.blob()) as T;
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

// ---------- Types (mirror the backend's responses) ----------

export interface Source {
  name: string;
  url: string;
  license: string;
  attribution: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  phone_number: string | null;
  sms_enabled: boolean;
  sms_alerts_enabled: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
}

export type Irrigation = "none" | "drip" | "sprinkler" | "furrow" | "flood" | "other";

export interface GeoPolygon {
  type: "Polygon";
  coordinates: number[][][];
}

export interface Farm {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  area_ha: number | null;
  location_name: string | null;
  boundary: GeoPolygon | null;
  irrigation: Irrigation | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}
export type FarmInput = Partial<Omit<Farm, "id" | "created_at" | "updated_at">> &
  Pick<Farm, "name" | "latitude" | "longitude">;

export type CropStatus = "planned" | "growing" | "harvested" | "failed";
export interface Crop {
  id: string;
  farm_id: string;
  crop: string;
  variety: string | null;
  area_ha: number | null;
  planted_on: string | null;
  expected_harvest_on: string | null;
  status: CropStatus;
  yield_kg: number | null;
  notes: string | null;
  created_at: string;
}
export type CropInput = Partial<Omit<Crop, "id" | "farm_id" | "created_at">> & Pick<Crop, "crop">;

export interface SoilTest {
  id: string;
  farm_id: string;
  sampled_on: string;
  depth_cm: number | null;
  ph: number | null;
  organic_carbon_pct: number | null;
  nitrogen_pct: number | null;
  phosphorus_ppm: number | null;
  potassium_ppm: number | null;
  cec_cmol_kg: number | null;
  ec_ds_m: number | null;
  texture: string | null;
  lab: string | null;
  notes: string | null;
  created_at: string;
}
export type SoilTestInput = Partial<Omit<SoilTest, "id" | "farm_id" | "created_at">> &
  Pick<SoilTest, "sampled_on">;

export interface Reading {
  id: string;
  metric: string;
  value: number;
  unit: string | null;
  recorded_at: string;
  source: "manual" | "csv" | "sensor";
  device_id: string | null;
}
export interface ReadingInput {
  metric: string;
  value: number;
  unit?: string | null;
  recorded_at?: string | null;
}
export interface MetricSummary {
  metric: string;
  unit: string | null;
  count: number;
  latest_value: number | null;
  latest_at: string;
  min: number;
  max: number;
  avg: number;
}

export interface FarmFile {
  id: string;
  kind: "photo" | "document" | "data";
  filename: string;
  content_type: string;
  size_bytes: number;
  caption: string | null;
  taken_on: string | null;
  created_at: string;
}

export interface Device {
  id: string;
  name: string;
  device_type: string | null;
  key_prefix: string;
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
}
export interface DeviceCreated extends Device {
  api_key: string;
}

export interface CurrentWeather {
  location: { latitude: number; longitude: number; elevation_m: number; timezone: string };
  time: string;
  conditions: {
    temperature_c: number | null;
    feels_like_c: number | null;
    humidity_pct: number | null;
    precipitation_mm: number | null;
    cloud_cover_pct: number | null;
    pressure_hpa: number | null;
    wind_speed_kmh: number | null;
    wind_direction_deg: number | null;
    wind_gusts_kmh: number | null;
    uv_index: number | null;
    is_day: boolean | null;
    weather_code: number | null;
    description: string | null;
  };
  source: Source;
}

export interface ForecastDay {
  date: string;
  temp_max_c: number;
  temp_min_c: number;
  precipitation_mm: number;
  precipitation_probability_pct: number;
  wind_speed_max_kmh: number;
  uv_index_max: number;
  sunrise: string;
  sunset: string;
  weather_code: number;
  description: string;
}
export interface Forecast {
  location: CurrentWeather["location"];
  days: ForecastDay[];
  source: Source;
}

export interface AirQuality {
  time: string;
  us_aqi: number | null;
  us_aqi_category: string | null;
  european_aqi: number | null;
  uv_index: number | null;
  pollutants_ugm3: Record<string, number | null>;
  source: Source;
}

export interface HistoryDay {
  date: string;
  temp_avg_c: number | null;
  temp_max_c: number | null;
  temp_min_c: number | null;
  precipitation_mm: number | null;
  humidity_pct: number | null;
  wind_speed_ms: number | null;
  solar_kwh_m2: number | null;
}
export interface ClimateHistory {
  start: string;
  end: string;
  days: HistoryDay[];
  source: Source;
}

export interface SeasonalMonth {
  month: string;
  rain_mm: number | null;
  rain_normal_mm: number | null;
  rain_anomaly_pct: number | null;
  rain_outlook: string | null;
  temp_anomaly_c: number | null;
  temp_outlook: string | null;
}
export interface Outlook {
  seasonal_forecast: { months: SeasonalMonth[]; note: string; source: Source } | null;
  climate_trend: {
    period: string;
    temp_trend_c_per_decade: number;
    rain_trend_mm_per_decade: number;
    temp_c: { first_10_years: number; last_10_years: number };
    annual_rain_mm: { first_10_years: number; last_10_years: number };
    years: { year: number; temp_c: number; rain_mm: number }[];
    source: Source;
  } | null;
  climate_projection: {
    baseline: string;
    future: string;
    scenario: string;
    temp_change_c: { average: number; low: number; high: number };
    rain_change_pct: { average: number; low: number; high: number } | null;
    note: string;
    source: Source;
  } | null;
  errors: string[];
}

export interface SatelliteLayer {
  id: string;
  title: string;
  description: string;
  category: string;
  latest_date: string;
  format: string;
  opaque: boolean;
  tile_url: string | null;
  max_zoom: number | null;
}

export interface SoilData {
  properties: {
    available: boolean;
    note: string | null;
    topsoil_0_30cm: Record<string, number | string | null>;
    source: Source;
  } | null;
  conditions: {
    soil_moisture_m3_m3: Record<string, number | null>;
    soil_temperature_c: Record<string, number | null>;
    next_7_days: {
      evapotranspiration_mm: number | null;
      rain_mm: number | null;
      water_balance_mm: number | null;
    };
  } | null;
  errors: string[];
}

export interface DiseaseRisk {
  id: string;
  name: string;
  type: "disease" | "pest";
  crops: string[];
  risk: "low" | "medium" | "high";
  favourable_days: string[];
  nearby_reports: number;
  criteria: string;
  basis: string;
  advice: string;
}
export interface OutbreakSummary {
  problem: string;
  problem_id: string | null;
  crops: string[];
  reports: number;
  nearest_km: number;
  latest: string;
  high_severity: number;
}
export interface DiseaseRiskResponse {
  period: string | null;
  crops_checked: string[];
  crops_without_rules: string[];
  risks: DiseaseRisk[];
  note: string;
  nearby_outbreaks: OutbreakSummary[];
}

export interface CropRecommendation {
  crop: string;
  type: "seasonal" | "perennial";
  score: number;
  score_if_limed: number | null;
  rating: "very suitable" | "suitable" | "marginal" | "not suitable";
  factors: { temperature: number; rainfall: number; soil_ph: number };
  growing_days: number;
  season_temp_c: number;
  season_rain_mm: number;
  best_planting_month: string | null;
  best_month_score: number | null;
  notes: string[];
}
export interface CropRecommendations {
  planting_month: string;
  inputs: {
    soil_ph: number | null;
    soil_ph_source: string | null;
    soil_texture: string | null;
    elevation_m: number | null;
    irrigated: boolean;
  };
  recommendations: CropRecommendation[];
  soil_advice: string[];
  data_gaps: string[];
  method: string;
}

export interface CropRequirement {
  crop: string;
  scientific_name: string;
  type: "seasonal" | "perennial";
  growing_days: number;
  topmn: number;
  topmx: number;
  ropmn: number;
  ropmx: number;
  phopmn: number;
  phopmx: number;
  altmx: number | null;
}

export type Severity3 = "low" | "medium" | "high";
export interface OutbreakReport {
  id: string;
  farm_id: string;
  crop: string;
  category: string;
  problem: string;
  problem_id: string | null;
  severity: Severity3;
  affected_pct: number | null;
  observed_on: string;
  notes: string | null;
  photo_file_id: string | null;
  created_at: string;
}
export interface NearbyReport {
  id: string;
  crop: string;
  category: string;
  problem: string;
  severity: Severity3;
  affected_pct: number | null;
  observed_on: string;
  distance_km: number;
  approx_location: { latitude: number; longitude: number };
}
export interface KnownProblem {
  id: string;
  name: string;
  type: string;
  crops: string[];
}

export type ReportStatus = "good" | "watch" | "action_needed";
export interface FarmReport {
  headline: string;
  overall_status: ReportStatus;
  summary: string;
  answer: string | null;
  sections: {
    topic: string;
    title: string;
    status: ReportStatus;
    findings: string;
    image_refs: number[];
  }[];
  actions: { priority: Severity3; action: string; when: string; why: string }[];
  risks: { risk: string; likelihood: Severity3; timeframe: string }[];
  outlook?: string;
  disease_alerts?: { name: string; crop: string; risk: Severity3; when: string; advice: string }[];
  crop_recommendations?: {
    crop: string;
    suitability: string;
    when_to_plant: string;
    why: string;
  }[];
  data_gaps: string[];
  sms_text?: string;
}
export interface AnalysisImage {
  index: number;
  kind: "satellite" | "photo";
  title: string;
  caption: string;
  layer: string | null;
  date: string | null;
  url: string;
  data_url?: string | null;
}
export type AnalysisStatus = "pending" | "running" | "completed" | "failed";
export interface AnalysisSummary {
  id: string;
  farm_id: string;
  status: AnalysisStatus;
  question: string | null;
  headline: string | null;
  overall_status: ReportStatus | null;
  provider: string | null;
  model: string | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
}
export interface Analysis extends AnalysisSummary {
  report: FarmReport | null;
  images: AnalysisImage[];
  data_gaps: string[];
  sms: { id: string; to: string; status: string; error: string | null; sent_at: string } | null;
}

export interface SmsMessage {
  id: string;
  farm_id: string | null;
  analysis_id: string | null;
  to: string;
  body: string;
  segments: number;
  status: "queued" | "sent" | "delivered" | "failed";
  provider_status: string | null;
  cost: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}
export interface SmsStatus {
  provider: string;
  ready: boolean;
  environment: "sandbox" | "production" | null;
  auto_send_analysis: boolean;
  detail: string | null;
}
export interface AiStatus {
  provider: string;
  model: string;
  ready: boolean;
  detail: string | null;
}

export interface FarmAlert {
  id: string;
  farm_id: string;
  kind: string;
  severity: "medium" | "high";
  title: string;
  message: string;
  starts_on: string | null;
  ends_on: string | null;
  sms_status: string | null;
  created_at: string;
}
export interface AlertPreview {
  alerts: {
    kind: string;
    key: string;
    severity: "medium" | "high";
    title: string;
    message: string;
    starts_on: string | null;
    ends_on: string | null;
    already_alerted: boolean;
  }[];
  sms_preview: string | null;
  would_text: boolean;
}

export type ChatMessage = { role: "user" | "assistant"; content: string };

// ---------- Endpoints ----------

const enc = encodeURIComponent;
const farmPath = (farmId: string) => `/api/farms/${enc(farmId)}`;

export const api = {
  // System & auth
  health: () => request<{ status: string; time: string }>("/health", { auth: false }),
  register: (body: {
    email: string;
    full_name: string;
    password: string;
    phone_number?: string | null;
  }) => request<AuthResponse>("/api/auth/register", { json: body, auth: false }),
  login: (body: { email: string; password: string }) =>
    request<AuthResponse>("/api/auth/login", { json: body, auth: false }),
  me: () => request<User>("/api/auth/me"),
  updateMe: (
    body: Partial<Pick<User, "full_name" | "phone_number" | "sms_enabled" | "sms_alerts_enabled">>,
  ) => request<User>("/api/auth/me", { method: "PATCH", json: body }),

  // Chat
  chat: (messages: ChatMessage[]) =>
    request<{ reply: string }>("/api/chat", { json: { messages } }),

  // Climate, satellite, soil
  currentWeather: (lat: number, lon: number) =>
    request<CurrentWeather>("/api/climate/current", { query: { lat, lon } }),
  forecast: (lat: number, lon: number, days = 7) =>
    request<Forecast>("/api/climate/forecast", { query: { lat, lon, days } }),
  airQuality: (lat: number, lon: number) =>
    request<AirQuality>("/api/climate/air-quality", { query: { lat, lon } }),
  climateHistory: (lat: number, lon: number, start: string, end?: string) =>
    request<ClimateHistory>("/api/climate/history", { query: { lat, lon, start, end } }),
  outlook: (lat: number, lon: number) =>
    request<Outlook>("/api/climate/outlook", { query: { lat, lon } }),
  satelliteLayers: () =>
    request<{ layers: SatelliteLayer[]; source: Source }>("/api/satellite/layers"),
  satelliteImage: (q: {
    lat: number;
    lon: number;
    layer: string;
    size_km?: number;
    width?: number;
    date?: string;
  }) => request<Response>("/api/satellite/image", { query: q, as: "response" }),
  soil: (lat: number, lon: number) => request<SoilData>("/api/soil", { query: { lat, lon } }),
  cropRequirements: () => request<{ crops: CropRequirement[]; source: Source }>("/api/crops"),
  knownProblems: () => request<{ problems: KnownProblem[] }>("/api/outbreaks/problems"),
  outbreaksNearby: (lat: number, lon: number, radius_km = 30, days = 30) =>
    request<{
      radius_km: number;
      days: number;
      summary: OutbreakSummary[];
      reports: NearbyReport[];
    }>("/api/outbreaks/nearby", { query: { lat, lon, radius_km, days } }),

  // Farms
  farms: () => request<Farm[]>("/api/farms"),
  farm: (farmId: string) => request<Farm>(farmPath(farmId)),
  createFarm: (body: FarmInput) => request<Farm>("/api/farms", { json: body }),
  updateFarm: (farmId: string, body: Partial<FarmInput>) =>
    request<Farm>(farmPath(farmId), { method: "PATCH", json: body }),
  deleteFarm: (farmId: string) => request<void>(farmPath(farmId), { method: "DELETE" }),

  crops: (farmId: string) => request<Crop[]>(`${farmPath(farmId)}/crops`),
  addCrop: (farmId: string, body: CropInput) =>
    request<Crop>(`${farmPath(farmId)}/crops`, { json: body }),
  updateCrop: (farmId: string, cropId: string, body: Partial<CropInput>) =>
    request<Crop>(`${farmPath(farmId)}/crops/${enc(cropId)}`, { method: "PATCH", json: body }),
  deleteCrop: (farmId: string, cropId: string) =>
    request<void>(`${farmPath(farmId)}/crops/${enc(cropId)}`, { method: "DELETE" }),

  soilTests: (farmId: string) => request<SoilTest[]>(`${farmPath(farmId)}/soil-tests`),
  addSoilTest: (farmId: string, body: SoilTestInput) =>
    request<SoilTest>(`${farmPath(farmId)}/soil-tests`, { json: body }),
  deleteSoilTest: (farmId: string, testId: string) =>
    request<void>(`${farmPath(farmId)}/soil-tests/${enc(testId)}`, { method: "DELETE" }),

  metrics: (farmId: string) =>
    request<{ metrics: { metric: string; unit: string }[] }>(
      `${farmPath(farmId)}/readings/metrics`,
    ),
  readings: (
    farmId: string,
    q: { metric?: string; from?: string; to?: string; limit?: number } = {},
  ) => request<Reading[]>(`${farmPath(farmId)}/readings`, { query: q }),
  readingsSummary: (farmId: string) =>
    request<{ metrics: MetricSummary[] }>(`${farmPath(farmId)}/readings/summary`),
  addReadings: (farmId: string, readings: ReadingInput[]) =>
    request<{ created: number }>(`${farmPath(farmId)}/readings`, { json: { readings } }),
  importReadingsCsv: (farmId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ created: number }>(`${farmPath(farmId)}/readings/csv`, { form });
  },
  deleteReading: (farmId: string, readingId: string) =>
    request<void>(`${farmPath(farmId)}/readings/${enc(readingId)}`, { method: "DELETE" }),

  files: (farmId: string, kind?: FarmFile["kind"]) =>
    request<FarmFile[]>(`${farmPath(farmId)}/files`, { query: { kind } }),
  uploadFile: (
    farmId: string,
    file: Blob,
    filename: string,
    caption?: string,
    takenOn?: string,
  ) => {
    const form = new FormData();
    form.append("file", file, filename);
    if (caption) form.append("caption", caption);
    if (takenOn) form.append("taken_on", takenOn);
    return request<FarmFile>(`${farmPath(farmId)}/files`, { form });
  },
  fileContent: (farmId: string, fileId: string) =>
    request<Blob>(`${farmPath(farmId)}/files/${enc(fileId)}/content`, { as: "blob" }),
  deleteFile: (farmId: string, fileId: string) =>
    request<void>(`${farmPath(farmId)}/files/${enc(fileId)}`, { method: "DELETE" }),

  devices: (farmId: string) => request<Device[]>(`${farmPath(farmId)}/devices`),
  registerDevice: (farmId: string, body: { name: string; device_type?: string | null }) =>
    request<DeviceCreated>(`${farmPath(farmId)}/devices`, { json: body }),
  deleteDevice: (farmId: string, deviceId: string) =>
    request<void>(`${farmPath(farmId)}/devices/${enc(deviceId)}`, { method: "DELETE" }),

  // Predictions
  diseaseRisk: (farmId: string, crops?: string) =>
    request<DiseaseRiskResponse>(`${farmPath(farmId)}/disease-risk`, { query: { crops } }),
  cropRecommendations: (farmId: string, planting_month?: string, limit = 10) =>
    request<CropRecommendations>(`${farmPath(farmId)}/crop-recommendations`, {
      query: { planting_month, limit },
    }),
  outbreaks: (farmId: string) => request<OutbreakReport[]>(`${farmPath(farmId)}/outbreaks`),
  reportOutbreak: (
    farmId: string,
    body: {
      crop: string;
      problem: string;
      severity?: Severity3;
      affected_pct?: number | null;
      notes?: string | null;
      observed_on?: string | null;
    },
  ) => request<OutbreakReport>(`${farmPath(farmId)}/outbreaks`, { json: body }),
  deleteOutbreak: (farmId: string, reportId: string) =>
    request<void>(`${farmPath(farmId)}/outbreaks/${enc(reportId)}`, { method: "DELETE" }),

  // AI analysis
  aiStatus: () => request<AiStatus>("/api/ai/status"),
  analyses: (farmId: string) => request<AnalysisSummary[]>(`${farmPath(farmId)}/analyses`),
  startAnalysis: (farmId: string, question?: string | null) =>
    request<AnalysisSummary>(`${farmPath(farmId)}/analyses`, {
      json: { question: question || null },
    }),
  analysis: (farmId: string, analysisId: string, embedImages = false) =>
    request<Analysis>(`${farmPath(farmId)}/analyses/${enc(analysisId)}`, {
      query: { embed_images: embedImages || undefined },
    }),
  deleteAnalysis: (farmId: string, analysisId: string) =>
    request<void>(`${farmPath(farmId)}/analyses/${enc(analysisId)}`, { method: "DELETE" }),
  sendAnalysisSms: (farmId: string, analysisId: string, phone_number?: string | null) =>
    request<SmsMessage>(`${farmPath(farmId)}/analyses/${enc(analysisId)}/sms`, {
      json: { phone_number: phone_number || null },
    }),

  // SMS & alerts
  smsStatus: () => request<SmsStatus>("/api/sms/status"),
  smsMessages: (limit = 50) => request<SmsMessage[]>("/api/sms/messages", { query: { limit } }),
  alerts: (farmId?: string, limit = 50) =>
    request<FarmAlert[]>("/api/alerts", { query: { farm_id: farmId, limit } }),
  alertsPreview: (farmId: string) => request<AlertPreview>(`${farmPath(farmId)}/alerts/preview`),
};

/** Stream a chat reply: calls onText for each piece; resolves when the reply is complete. */
export async function streamChat(
  messages: ChatMessage[],
  onText: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await request<Response>("/api/chat/stream", {
    json: { messages },
    as: "response",
    ...(signal ? { signal } : {}),
  });
  const reader = response.body?.getReader();
  if (!reader) throw new ApiError(0, "Streaming is not supported in this browser.");
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const raw of events) {
      const event = /^event: (.*)$/m.exec(raw)?.[1];
      const data: unknown = JSON.parse(/^data: (.*)$/m.exec(raw)?.[1] ?? "null");
      if (event === "delta" && data && typeof data === "object" && "text" in data)
        onText(String(data.text));
      if (event === "done") return;
      if (event === "error") {
        const message =
          data && typeof data === "object" && "error" in data ? String(data.error) : "Chat failed";
        throw new ApiError(502, message);
      }
    }
  }
}

/** Wait for an analysis to finish (polls every few seconds). */
export async function waitForAnalysis(
  farmId: string,
  analysisId: string,
  {
    intervalMs = 4000,
    timeoutMs = 240_000,
    onStatus,
  }: { intervalMs?: number; timeoutMs?: number; onStatus?: (s: AnalysisStatus) => void } = {},
): Promise<Analysis> {
  const started = Date.now();
  for (;;) {
    const a = await api.analysis(farmId, analysisId);
    onStatus?.(a.status);
    if (a.status === "completed" || a.status === "failed") return a;
    if (Date.now() - started > timeoutMs)
      throw new ApiError(
        504,
        "The analysis is taking longer than expected. Check it again in a minute.",
      );
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
