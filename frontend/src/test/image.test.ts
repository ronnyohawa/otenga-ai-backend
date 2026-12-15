import { describe, expect, it } from "vitest";

import { fitWithin } from "@/lib/image";

describe("photo size before upload", () => {
  it("shrinks a large photo so its long side is 1600px", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
  });

  it("leaves a small photo at its own size", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
