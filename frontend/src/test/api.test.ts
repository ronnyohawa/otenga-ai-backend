import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { diagnoseCrop, getWeather, type AnalyseInput } from "@/lib/api";
import { api, ApiError, getToken, setToken } from "@/lib/backend";

const input: AnalyseInput = {
  image: new Blob(["x"], { type: "image/jpeg" }),
  crop: "maize",
  lat: -0.09,
  lon: 34.77,
  language: "sw",
};

const forecast = {
  location: { latitude: -0.09, longitude: 34.77, elevation_m: 1200, timezone: "Africa/Nairobi" },
  days: [
    {
      date: "2026-12-15",
      temp_max_c: 28.5,
      temp_min_c: 14.7,
      precipitation_mm: 0.34,
      precipitation_probability_pct: 51,
      wind_speed_max_kmh: 15.5,
      uv_index_max: 9,
      sunrise: "",
      sunset: "",
      weather_code: 51,
      description: "Light drizzle",
    },
  ],
  source: { name: "Open-Meteo", url: "", license: "", attribution: "" },
};

const completedAnalysis = {
  id: "a1",
  farm_id: "f1",
  status: "completed",
  question: "q",
  headline: "Fall armyworm in your maize",
  overall_status: "action_needed",
  provider: "claude",
  model: "claude-opus-5-5",
  error: null,
  created_at: "2026-12-15T10:00:00Z",
  completed_at: "2026-12-15T10:01:00Z",
  images: [],
  data_gaps: [],
  sms: null,
  report: {
    headline: "Fall armyworm in your maize",
    overall_status: "action_needed",
    summary: "summary",
    answer: "answer",
    sections: [
      { topic: "weather", title: "Dry week", status: "watch", findings: "", image_refs: [] },
      {
        topic: "pests_diseases",
        title: "Fall armyworm",
        status: "action_needed",
        findings: "",
        image_refs: [4],
      },
    ],
    actions: [
      {
        priority: "high",
        action: "Treat the funnels",
        when: "Ijumaa asubuhi",
        why: "Mvua inakuja",
      },
    ],
    risks: [],
    data_gaps: [],
    sms_text: "Tibu viwavijeshi leo.",
  },
};

function respond(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
}

beforeEach(() => setToken(null));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setToken(null);
});

describe("demo mode fallback", () => {
  it("uses mock data without calling the network when VITE_API_URL is not set", async () => {
    vi.stubEnv("VITE_API_URL", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await diagnoseCrop(input);

    expect(result.demo).toBe(true);
    expect(result.data.weather.days).toHaveLength(7);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stays in demo mode for a visitor who is not signed in", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await diagnoseCrop({ ...input, farmId: "f1" });

    expect(result.demo).toBe(true);
    expect(result.data.diagnosis).not.toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to demo weather when the forecast request fails", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    setToken("token");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await getWeather(-0.09, 34.77);

    expect(result.demo).toBe(true);
    expect(result.data.days).toHaveLength(7);
  });
});

describe("live backend", () => {
  it("maps the backend forecast onto the weather strip", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test/");
    setToken("token");
    const fetchMock = vi.fn().mockImplementation(() => respond(forecast));
    vi.stubGlobal("fetch", fetchMock);

    const result = await getWeather(-0.09, 34.77, "Kisumu");

    expect(result).toEqual({
      demo: false,
      data: {
        location_name: "Kisumu",
        days: [
          {
            date: "2026-12-15",
            rain_mm: 0.3,
            rain_chance: 51,
            temp_max: 28.5,
            temp_min: 14.7,
            wind_max_kmh: 15.5,
          },
        ],
      },
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.test/api/climate/forecast?lat=-0.09&lon=34.77&days=7");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer token");
  });

  it("diagnoses through the farm analysis when signed in with a farm", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    setToken("token");
    const calls: { method: string; url: string; body: BodyInit | null | undefined }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string, init: RequestInit) => {
        calls.push({ method: init.method ?? "GET", url, body: init.body });
        if (url.endsWith("/api/farms/f1/files"))
          return respond({ id: "file1", kind: "photo" }, 201);
        if (url.endsWith("/api/farms/f1/analyses") && init.method === "POST")
          return respond({ ...completedAnalysis, status: "pending", report: undefined }, 202);
        if (url.includes("/api/farms/f1/analyses/a1")) return respond(completedAnalysis);
        if (url.includes("/api/climate/forecast")) return respond(forecast);
        return respond({ detail: "not found" }, 404);
      }),
    );

    const result = await diagnoseCrop({ ...input, farmId: "f1", placeName: "Kisumu" });

    expect(result.demo).toBe(false);
    expect(result.data).toMatchObject({
      issue_found: true,
      diagnosis: "Fall armyworm",
      severity: "high",
      action: "Treat the funnels",
      best_day_to_act: "Ijumaa asubuhi",
      weather_reasoning: "Mvua inakuja",
      farmer_message: "Tibu viwavijeshi leo.",
      farm_id: "f1",
      analysis_id: "a1",
    });
    expect(result.data.weather.location_name).toBe("Kisumu");
    // The photo is uploaded first, then the analysis asks for an answer in the chosen language.
    expect(calls[0]?.url).toMatch(/\/api\/farms\/f1\/files$/);
    const start = calls.find((c) => c.method === "POST" && c.url.endsWith("/analyses"));
    expect(JSON.parse(String(start?.body)).question).toContain("Answer in Kiswahili");
  });

  it("shows a signed-in farmer the real error instead of demo data", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    setToken("token");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => respond({ detail: "Farm not found" }, 404)),
    );

    await expect(diagnoseCrop({ ...input, farmId: "f1" })).rejects.toThrow("Farm not found");
  });
});

describe("backend client", () => {
  it("turns FastAPI validation errors into a readable message", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementation(() =>
          respond(
            {
              detail: [
                { loc: ["body", "password"], msg: "Value error, Password must contain a number" },
              ],
            },
            422,
          ),
        ),
    );

    const error = await api
      .register({ email: "a@b.co", full_name: "A", password: "abcdefgh" })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).message).toBe("Password must contain a number");
  });

  it("signs the user out when the server rejects the token", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    setToken("expired");
    const onLogout = vi.fn();
    window.addEventListener("otenga:logout", onLogout);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => respond({ detail: "Not authenticated" }, 401)),
    );

    await expect(api.farms()).rejects.toThrow("Not authenticated");

    expect(getToken()).toBeNull();
    expect(onLogout).toHaveBeenCalledOnce();
    window.removeEventListener("otenga:logout", onLogout);
  });
});
