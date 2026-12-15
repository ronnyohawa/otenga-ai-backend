import { Loader2, Save } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Field, inputClass, selectClass } from "@/components/Field";
import { LocationPicker, type FarmLocation } from "@/components/LocationPicker";
import { InlineError } from "@/components/QueryState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/i18n/LanguageContext";
import type { Farm, FarmInput, Irrigation } from "@/lib/backend";
import { numOrNull, strOrNull } from "@/lib/format";

export const IRRIGATION: Irrigation[] = ["none", "drip", "sprinkler", "furrow", "flood", "other"];

/** Create or edit a farm. */
export function FarmForm({
  farm,
  onSubmit,
}: {
  farm?: Farm;
  onSubmit: (input: FarmInput) => Promise<unknown>;
}) {
  const { t } = useLanguage();
  const [name, setName] = useState(farm?.name ?? "");
  const [location, setLocation] = useState<FarmLocation | null>(
    farm ? { lat: farm.latitude, lon: farm.longitude, county: farm.location_name } : null,
  );
  const [place, setPlace] = useState(farm?.location_name ?? "");
  const [area, setArea] = useState(farm?.area_ha?.toString() ?? "");
  const [irrigation, setIrrigation] = useState<Irrigation>(farm?.irrigation ?? "none");
  const [notes, setNotes] = useState(farm?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!location) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        name,
        latitude: Math.round(location.lat * 1e5) / 1e5,
        longitude: Math.round(location.lon * 1e5) / 1e5,
        location_name: strOrNull(place) ?? location.county,
        area_ha: numOrNull(area),
        irrigation,
        notes: strOrNull(notes),
      });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field id="farm-name" label={t("farm.name")}>
        <Input
          id="farm-name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          placeholder={t("farm.namePlaceholder")}
        />
      </Field>
      <div className="space-y-1.5">
        <p className="text-base font-semibold">{t("location.title")}</p>
        <LocationPicker
          id="farm-location"
          value={location}
          onChange={(loc) => {
            setLocation(loc);
            if (loc.county && !place) setPlace(loc.county);
          }}
        />
        {location ? (
          <p className="text-sm text-muted-foreground">
            {t("farm.coordinates", { lat: location.lat.toFixed(4), lon: location.lon.toFixed(4) })}
          </p>
        ) : null}
      </div>
      <Field id="farm-place" label={t("farm.place")}>
        <Input
          id="farm-place"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          className={inputClass}
          placeholder="Kitale, Trans-Nzoia"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="farm-area" label={t("farm.area")}>
          <Input
            id="farm-area"
            type="number"
            min="0"
            step="0.1"
            inputMode="decimal"
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field id="farm-irrigation" label={t("farm.irrigation")}>
          <select
            id="farm-irrigation"
            value={irrigation}
            onChange={(e) => setIrrigation(e.target.value as Irrigation)}
            className={selectClass}
          >
            {IRRIGATION.map((i) => (
              <option key={i} value={i}>
                {t(`irrigation.${i}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field id="farm-notes" label={t("farm.notes")}>
        <Textarea
          id="farm-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="min-h-20 rounded-xl text-base"
        />
      </Field>
      {error ? <InlineError error={error} /> : null}
      <Button type="submit" size="xl" className="w-full" disabled={busy || !location}>
        {busy ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <Save aria-hidden="true" />
        )}
        {farm ? t("common.save") : t("farm.create")}
      </Button>
    </form>
  );
}
