// MOCK data for demo mode: used when VITE_API_URL is not set or a request fails.
// Nothing here is a real analysis. The Dholuo demo text falls back to English on
// purpose: Dholuo wording must come from a native speaker, never be invented.
import { translate, type Language } from "@/i18n/translate";

import type { AnalyseInput, DiagnoseResponse, DroneResponse, DroneZone, Weather } from "./api";
import { nearestCounty } from "./counties";
import { renderHeatmapBase64 } from "./heatmap";
import { longDayKey, toIsoDay } from "./weather";

type TextLanguage = "en" | "sw";
type Text = Record<TextLanguage, string>;

function textLanguage(language: Language): TextLanguage {
  return language === "sw" ? "sw" : "en";
}

// Rain today, heavy rain for two days, then a dry window on day 3.
const FORECAST = [
  { rain_mm: 2, rain_chance: 35, temp_max: 28, temp_min: 18, wind_max_kmh: 12 },
  { rain_mm: 18, rain_chance: 85, temp_max: 25, temp_min: 17, wind_max_kmh: 20 },
  { rain_mm: 9, rain_chance: 70, temp_max: 26, temp_min: 17, wind_max_kmh: 16 },
  { rain_mm: 0, rain_chance: 10, temp_max: 29, temp_min: 18, wind_max_kmh: 8 },
  { rain_mm: 1, rain_chance: 20, temp_max: 30, temp_min: 19, wind_max_kmh: 10 },
  { rain_mm: 6, rain_chance: 55, temp_max: 27, temp_min: 18, wind_max_kmh: 14 },
  { rain_mm: 0, rain_chance: 15, temp_max: 29, temp_min: 18, wind_max_kmh: 9 },
];
const BEST_DAY_INDEX = 3;

export function mockWeather(lat: number, lon: number, today: Date = new Date()): Weather {
  return {
    location_name: nearestCounty(lat, lon).name,
    days: FORECAST.map((day, index) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + index);
      return { date: toIsoDay(date), ...day };
    }),
  };
}

interface MockProblem {
  diagnosis: Text;
  severity: DiagnoseResponse["severity"];
  confidence: DiagnoseResponse["confidence"];
  action: Text;
}

const DEFAULT_PROBLEM: MockProblem = {
  diagnosis: { en: "Leaf spot disease", sw: "Ugonjwa wa madoa ya majani" },
  severity: "low",
  confidence: "medium",
  action: {
    en: "Remove the worst affected leaves and take them out of the field. Avoid watering the leaves from above. If the spots keep spreading, spray a copper-based fungicide.",
    sw: "Ondoa majani yaliyoathirika zaidi na uyatoe shambani. Epuka kumwagilia majani kutoka juu. Madoa yakiendelea kuenea, nyunyizia dawa ya ukungu yenye shaba.",
  },
};

const PROBLEMS: Record<string, MockProblem> = {
  maize: {
    diagnosis: { en: "Fall armyworm", sw: "Viwavijeshi vamizi" },
    severity: "medium",
    confidence: "high",
    action: {
      en: "Spray a recommended insecticide into the leaf funnel of the affected plants. On a small plot, pick the caterpillars by hand and crush them.",
      sw: "Nyunyizia dawa ya wadudu inayopendekezwa ndani ya moyo wa mimea iliyoathirika. Kwenye shamba dogo, okota viwavi kwa mkono na uwaue.",
    },
  },
  tomatoes: {
    diagnosis: { en: "Late blight", sw: "Bakajani chelewa" },
    severity: "high",
    confidence: "high",
    action: {
      en: "Remove and bury the affected leaves and fruits. Spray a fungicide with mancozeb or copper on the whole plot, covering both sides of the leaves.",
      sw: "Ondoa na ufukie majani na matunda yaliyoathirika. Nyunyizia dawa ya ukungu yenye mancozeb au shaba kwenye shamba lote, pande zote mbili za majani.",
    },
  },
  beans: {
    diagnosis: { en: "Bean rust", sw: "Kutu ya maharagwe" },
    severity: "medium",
    confidence: "medium",
    action: {
      en: "Spray a fungicide recommended for bean rust. Do not walk through the field when the leaves are wet, so the disease does not spread.",
      sw: "Nyunyizia dawa ya ukungu inayopendekezwa kwa kutu ya maharagwe. Usipite shambani majani yakiwa na unyevu, ili ugonjwa usienee.",
    },
  },
};

export function mockDiagnose(input: AnalyseInput, today: Date = new Date()): DiagnoseResponse {
  const lang = textLanguage(input.language);
  const problem = PROBLEMS[input.crop] ?? DEFAULT_PROBLEM;
  const weather = mockWeather(input.lat, input.lon, today);
  const bestDate = weather.days[BEST_DAY_INDEX]?.date ?? toIsoDay(today);
  const dayName = translate(lang, longDayKey(bestDate));

  const bestDay: Text = { en: `${dayName} morning`, sw: `${dayName} asubuhi` };
  const reasoning: Text = {
    en: `Heavy rain is expected tomorrow and would wash the spray away. ${dayName} will be dry with light wind.`,
    sw: `Mvua kubwa inatarajiwa kesho na itaosha dawa. ${dayName} kutakuwa kukavu na upepo mdogo.`,
  };
  const message: Text = {
    en: `Otenga AI: Your crop has ${problem.diagnosis.en.toLowerCase()}. ${problem.action.en} Don't spray today, rain is coming tomorrow. Spray on ${bestDay.en}.`,
    sw: `Otenga AI: Zao lako lina ${problem.diagnosis.sw.toLowerCase()}. ${problem.action.sw} Usinyunyizie dawa leo, mvua inakuja kesho. Nyunyizia ${bestDay.sw}.`,
  };

  return {
    issue_found: true,
    diagnosis: problem.diagnosis[lang],
    confidence: problem.confidence,
    severity: problem.severity,
    needs_better_photo: false,
    action: problem.action[lang],
    best_day_to_act: bestDay[lang],
    weather_reasoning: reasoning[lang],
    farmer_message: message[lang],
    weather,
  };
}

const MOCK_ZONES: DroneZone[] = [
  { zone: "north-west", score: 86, status: "healthy" },
  { zone: "north", score: 78, status: "healthy" },
  { zone: "north-east", score: 52, status: "watch" },
  { zone: "west", score: 81, status: "healthy" },
  { zone: "centre", score: 64, status: "watch" },
  { zone: "east", score: 34, status: "problem" },
  { zone: "south-west", score: 88, status: "healthy" },
  { zone: "south", score: 71, status: "healthy" },
  { zone: "south-east", score: 41, status: "problem" },
];

const ZONE_ADVICE: Record<string, Text> = {
  "north-east": {
    en: "Leaves are starting to yellow. Check for pests under the leaves this week.",
    sw: "Majani yanaanza kuwa ya njano. Kagua wadudu chini ya majani wiki hii.",
  },
  centre: {
    en: "Growth is uneven. Check for standing water after the coming rain.",
    sw: "Ukuaji hauko sawa. Angalia kama maji yanatuama baada ya mvua inayokuja.",
  },
  east: {
    en: "Strong stress along the eastern edge. Send close-up photos of the leaves before spraying.",
    sw: "Zao limedhoofika sana upande wa mashariki. Tuma picha za karibu za majani kabla ya kunyunyizia dawa.",
  },
  "south-east": {
    en: "Plants are thin and pale. This may be pest damage or poor soil; inspect it on foot.",
    sw: "Mimea ni dhaifu na imefifia. Huenda ni wadudu au udongo duni; kagua kwa miguu.",
  },
};

export function mockDrone(input: AnalyseInput, today: Date = new Date()): DroneResponse {
  const lang = textLanguage(input.language);
  const weather = mockWeather(input.lat, input.lon, today);
  const bestDate = weather.days[BEST_DAY_INDEX]?.date ?? toIsoDay(today);
  const dayName = translate(lang, longDayKey(bestDate));
  const fieldScore = Math.round(
    MOCK_ZONES.reduce((sum, zone) => sum + zone.score, 0) / MOCK_ZONES.length,
  );

  const summary: Text = {
    en: `Most of the field is healthy, but the eastern side is under stress. Two zones need attention and two should be watched. Plan any spraying for ${dayName}, after the rain.`,
    sw: `Sehemu kubwa ya shamba ina afya, lakini upande wa mashariki umedhoofika. Kanda mbili zinahitaji uangalizi na mbili zifuatiliwe. Panga kunyunyizia dawa ${dayName}, baada ya mvua.`,
  };
  const message: Text = {
    en: `Otenga AI: The eastern side of the field needs attention. Please check the east and south-east corners and send close-up photos. Do not spray before ${dayName}; rain is coming.`,
    sw: `Otenga AI: Upande wa mashariki wa shamba unahitaji uangalizi. Tafadhali kagua pembe za mashariki na kusini-mashariki na utume picha za karibu. Usinyunyizie dawa kabla ya ${dayName}; mvua inakuja.`,
  };

  return {
    heatmap_png_base64: renderHeatmapBase64(MOCK_ZONES.map((zone) => zone.score)),
    field_score: fieldScore,
    zones: MOCK_ZONES,
    summary: summary[lang],
    zone_advice: Object.entries(ZONE_ADVICE).map(([zone, advice]) => ({
      zone,
      advice: advice[lang],
    })),
    farmer_message: message[lang],
    weather,
  };
}
