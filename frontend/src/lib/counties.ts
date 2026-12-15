export interface County {
  name: string;
  lat: number;
  lon: number;
}

// Preset coordinates (county headquarters) used when GPS is not available.
export const COUNTIES: County[] = [
  { name: "Kisumu", lat: -0.0917, lon: 34.768 },
  { name: "Siaya", lat: 0.0607, lon: 34.2881 },
  { name: "Homa Bay", lat: -0.5273, lon: 34.4571 },
  { name: "Migori", lat: -1.0634, lon: 34.4731 },
  { name: "Kakamega", lat: 0.2827, lon: 34.7519 },
  { name: "Nakuru", lat: -0.3031, lon: 36.08 },
  { name: "Machakos", lat: -1.5177, lon: 37.2634 },
  { name: "Meru", lat: 0.0463, lon: 37.6559 },
  { name: "Kiambu", lat: -1.1714, lon: 36.8356 },
];

export function nearestCounty(lat: number, lon: number): County {
  let best: County = { name: "Kisumu", lat: -0.0917, lon: 34.768 };
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const county of COUNTIES) {
    const distance = (county.lat - lat) ** 2 + (county.lon - lon) ** 2;
    if (distance < bestDistance) {
      best = county;
      bestDistance = distance;
    }
  }
  return best;
}
