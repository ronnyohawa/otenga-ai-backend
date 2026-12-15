import { describe, expect, it } from "vitest";

import type { WeatherDay } from "@/lib/api";
import { findActionDayIndex } from "@/lib/weather";

// 2026-12-14 is a Monday.
const days: WeatherDay[] = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"].map(
  (date) => ({ date, rain_mm: 0, rain_chance: 0, temp_max: 28, temp_min: 18, wind_max_kmh: 5 }),
);

describe("day highlighted in the weather strip", () => {
  it("matches a weekday named in English or Kiswahili", () => {
    expect(findActionDayIndex("Friday morning", days)).toBe(4);
    expect(findActionDayIndex("Alhamisi asubuhi", days)).toBe(3);
  });

  it("matches tomorrow, today and a plain date", () => {
    expect(findActionDayIndex("Kesho asubuhi", days)).toBe(1);
    expect(findActionDayIndex("Today, before noon", days)).toBe(0);
    expect(findActionDayIndex("2026-12-16", days)).toBe(2);
  });

  it("highlights nothing when the day is not in the forecast", () => {
    expect(findActionDayIndex("Next month", days)).toBe(-1);
  });
});
