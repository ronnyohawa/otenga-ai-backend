// Draws a stand-in health heatmap for demo mode. The real one comes from the API.

function ramp(score: number): [number, number, number] {
  const s = Math.max(0, Math.min(100, score));
  const red: [number, number, number] = [205, 62, 48];
  const amber: [number, number, number] = [238, 178, 56];
  const green: [number, number, number] = [58, 150, 84];
  const [from, to, t] = s < 55 ? [red, amber, s / 55] : [amber, green, (s - 55) / 45];
  return [0, 1, 2].map((i) => Math.round((from[i] ?? 0) + ((to[i] ?? 0) - (from[i] ?? 0)) * t)) as [
    number,
    number,
    number,
  ];
}

/** scores: nine zone scores, row by row from north-west to south-east. Browser only. */
export function renderHeatmapBase64(scores: number[]): string {
  if (typeof document === "undefined") return "";
  const cells = 12;
  const small = document.createElement("canvas");
  small.width = cells;
  small.height = cells;
  const smallContext = small.getContext("2d");
  if (!smallContext) return "";

  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const zone = Math.floor((y * 3) / cells) * 3 + Math.floor((x * 3) / cells);
      const noise = Math.sin(x * 1.7 + 0.6) * Math.cos(y * 2.3 + 1.1) * 8;
      const [r, g, b] = ramp((scores[zone] ?? 70) + noise);
      smallContext.fillStyle = `rgb(${r}, ${g}, ${b})`;
      smallContext.fillRect(x, y, 1, 1);
    }
  }

  const large = document.createElement("canvas");
  large.width = 480;
  large.height = 480;
  const largeContext = large.getContext("2d");
  if (!largeContext) return "";
  largeContext.imageSmoothingEnabled = true;
  largeContext.imageSmoothingQuality = "high";
  largeContext.drawImage(small, 0, 0, large.width, large.height);
  return large.toDataURL("image/png").split(",")[1] ?? "";
}
