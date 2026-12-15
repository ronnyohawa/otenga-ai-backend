import { afterEach, describe, expect, it, vi } from "vitest";

import { diagnoseCrop, type AnalyseInput } from "@/lib/api";

const input: AnalyseInput = {
  image: new Blob(["x"], { type: "image/jpeg" }),
  crop: "maize",
  lat: -0.09,
  lon: 34.77,
  language: "sw",
};

const liveAnswer = {
  issue_found: true,
  diagnosis: "Live diagnosis",
  confidence: "high",
  severity: "low",
  needs_better_photo: false,
  action: "a",
  best_day_to_act: "b",
  weather_reasoning: "c",
  farmer_message: "d",
  weather: { location_name: "Kisumu", days: [] },
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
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

  it("falls back to mock data when the request fails", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await diagnoseCrop(input);

    expect(result.demo).toBe(true);
    expect(result.data.diagnosis).not.toBe("");
  });

  it("returns the live answer, sent to /api/diagnose, when the backend responds", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test/");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(liveAnswer)));
    vi.stubGlobal("fetch", fetchMock);

    const result = await diagnoseCrop(input);

    expect(result).toEqual({ data: liveAnswer, demo: false });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.test/api/diagnose");
    expect(init.method).toBe("POST");
    const body = init.body as FormData;
    expect(body.get("crop")).toBe("maize");
    expect(body.get("language")).toBe("sw");
    expect(body.get("lat")).toBe("-0.09");
  });
});
