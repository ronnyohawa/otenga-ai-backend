import { CheckCircle2, LocateFixed, Loader2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import { COUNTIES } from "@/lib/counties";

export interface FarmLocation {
  lat: number;
  lon: number;
  /** County name, or null when the phone's own position is used. */
  county: string | null;
}

export function LocationPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: FarmLocation | null;
  onChange: (location: FarmLocation) => void;
}) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<"idle" | "finding" | "failed">("idle");

  function useMyLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("failed");
      return;
    }
    setStatus("finding");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setStatus("idle");
        onChange({ lat: position.coords.latitude, lon: position.coords.longitude, county: null });
      },
      () => setStatus("failed"),
      { timeout: 10_000, maximumAge: 600_000 },
    );
  }

  const usingGps = value !== null && value.county === null;

  return (
    <div className="space-y-4">
      <Button
        type="button"
        size="xl"
        variant={usingGps ? "secondary" : "outline"}
        className="w-full"
        onClick={useMyLocation}
        disabled={status === "finding"}
      >
        {status === "finding" ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : usingGps ? (
          <CheckCircle2 aria-hidden="true" />
        ) : (
          <LocateFixed aria-hidden="true" />
        )}
        {status === "finding"
          ? t("location.finding")
          : usingGps
            ? t("location.found")
            : t("location.useMine")}
      </Button>

      {status === "failed" ? (
        <p role="alert" className="rounded-xl bg-gold-soft px-3 py-2.5 text-base">
          {t("location.failed")}
        </p>
      ) : null}

      <div>
        <label htmlFor={id} className="mb-1.5 block text-base font-medium">
          {t("location.orCounty")}
        </label>
        <select
          id={id}
          value={value?.county ?? ""}
          onChange={(event) => {
            const county = COUNTIES.find((item) => item.name === event.target.value);
            if (county) {
              setStatus("idle");
              onChange({ lat: county.lat, lon: county.lon, county: county.name });
            }
          }}
          className="h-14 w-full cursor-pointer rounded-2xl border border-input bg-background px-4 text-lg font-medium focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          <option value="" disabled>
            {t("location.choose")}
          </option>
          {COUNTIES.map((county) => (
            <option key={county.name} value={county.name}>
              {county.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
