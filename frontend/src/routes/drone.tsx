import { createFileRoute } from "@tanstack/react-router";
import { RotateCcw, ScanSearch, Send } from "lucide-react";
import { useState } from "react";

import { CropPicker } from "@/components/CropPicker";
import { DemoBadge } from "@/components/DemoBadge";
import { EagleLoader } from "@/components/EagleLoader";
import { ErrorCard } from "@/components/ErrorCard";
import { LocationPicker, type FarmLocation } from "@/components/LocationPicker";
import { PhotoPicker } from "@/components/PhotoPicker";
import { StatusPill } from "@/components/StatusPill";
import { StepCard } from "@/components/StepCard";
import { Button } from "@/components/ui/button";
import { WeatherStrip } from "@/components/WeatherStrip";
import { useObjectUrl } from "@/hooks/use-object-url";
import { useLanguage } from "@/i18n/LanguageContext";
import type { TranslationKey } from "@/i18n/translate";
import {
  analyseDroneImage,
  type ApiResult,
  type DroneResponse,
  type DroneZone,
  type ZoneStatus,
} from "@/lib/api";
import type { CropId } from "@/lib/crops";
import { compressImage } from "@/lib/image";
import { whatsappShareUrl } from "@/lib/share";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/drone")({
  head: () => ({
    meta: [
      { title: "Cooperative drone dashboard — Otenga AI" },
      {
        name: "description",
        content:
          "Upload a drone image of a field to get a crop health heatmap, flagged zones and weather-timed advice for the whole cooperative.",
      },
      { property: "og:title", content: "Cooperative drone dashboard — Otenga AI" },
      {
        property: "og:description",
        content:
          "Upload a drone image of a field to get a crop health heatmap, flagged zones and weather-timed advice for the whole cooperative.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DronePage,
});

// Row by row, as the zones lie on the field.
const ZONE_ORDER = [
  "north-west",
  "north",
  "north-east",
  "west",
  "centre",
  "east",
  "south-west",
  "south",
  "south-east",
] as const;
type ZoneId = (typeof ZONE_ORDER)[number];

function zoneId(name: string): ZoneId | null {
  const id = name.trim().toLowerCase().replace(/[\s_]+/g, "-").replace("center", "centre");
  return ZONE_ORDER.find((zone) => zone === id) ?? null;
}

const ZONE_FILL: Record<ZoneStatus, string> = {
  healthy: "bg-status-healthy/35",
  watch: "bg-status-watch/50",
  problem: "bg-status-problem/50",
};

function scoreTone(score: number): ZoneStatus {
  if (score >= 70) return "healthy";
  if (score >= 50) return "watch";
  return "problem";
}

const SCORE_BAR: Record<ZoneStatus, string> = {
  healthy: "bg-status-healthy",
  watch: "bg-status-watch",
  problem: "bg-status-problem",
};

type View =
  | { kind: "form" }
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "result"; result: ApiResult<DroneResponse> };

function DronePage() {
  const { t, language } = useLanguage();
  const [image, setImage] = useState<File | null>(null);
  const [crop, setCrop] = useState<CropId | null>(null);
  const [location, setLocation] = useState<FarmLocation | null>(null);
  const [view, setView] = useState<View>({ kind: "form" });

  const ready = image !== null && crop !== null && location !== null;

  function show(next: View) {
    setView(next);
    window.scrollTo({ top: 0 });
  }

  async function analyse() {
    if (!image || !crop || !location) return;
    show({ kind: "loading" });
    try {
      const compressed = await compressImage(image);
      const result = await analyseDroneImage({
        image: compressed,
        crop,
        lat: location.lat,
        lon: location.lon,
        language,
      });
      show({ kind: "result", result });
    } catch {
      show({ kind: "error" });
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
      {view.kind === "loading" ? <EagleLoader text={t("drone.loading")} /> : null}

      {view.kind === "error" ? (
        <ErrorCard message={t("common.errorPhoto")} onRetry={() => show({ kind: "form" })} />
      ) : null}

      {view.kind === "form" ? (
        <div className="mx-auto max-w-3xl">
          <h1 className="text-4xl font-bold sm:text-5xl">{t("drone.title")}</h1>
          <p className="mt-2 text-lg text-muted-foreground">{t("drone.intro")}</p>

          <div className="mt-6 space-y-4">
            <StepCard number={1} title={t("drone.photoTitle")}>
              <PhotoPicker
                id="drone-image"
                file={image}
                onChange={setImage}
                useCamera={false}
                tip={t("drone.photoTip")}
                pickLabel={t("drone.choose")}
                changeLabel={t("photo.change")}
                alt={t("drone.photoAlt")}
              />
            </StepCard>
            <StepCard number={2} title={t("crop.title")}>
              <CropPicker value={crop} onChange={setCrop} />
            </StepCard>
            <StepCard number={3} title={t("location.title")}>
              <LocationPicker id="field-county" value={location} onChange={setLocation} />
            </StepCard>
          </div>

          <div className="mt-6">
            <Button type="button" size="xl" className="w-full" disabled={!ready} onClick={analyse}>
              <ScanSearch aria-hidden="true" />
              {t("drone.analyse")}
            </Button>
            {!ready ? (
              <p className="mt-3 text-center text-base text-muted-foreground">
                {t("drone.missing")}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {view.kind === "result" ? (
        <DroneResult
          result={view.result}
          image={image}
          onReset={() => {
            setImage(null);
            show({ kind: "form" });
          }}
        />
      ) : null}
    </div>
  );
}

function DroneResult({
  result,
  image,
  onReset,
}: {
  result: ApiResult<DroneResponse>;
  image: File | null;
  onReset: () => void;
}) {
  const { t } = useLanguage();
  const { data, demo } = result;
  const originalUrl = useObjectUrl(image);
  const [pane, setPane] = useState<"original" | "heatmap">("original");
  const [activeZone, setActiveZone] = useState<ZoneId | null>(null);
  const [aspectRatio, setAspectRatio] = useState<number>(4 / 3);

  const zonesById = new Map<ZoneId, DroneZone>();
  for (const zone of data.zones) {
    const id = zoneId(zone.zone);
    if (id) zonesById.set(id, zone);
  }
  const zoneName = (name: string) => {
    const id = zoneId(name);
    return id ? t(`zone.${id}` as TranslationKey) : name;
  };

  const flagged = data.zones.filter((zone) => zone.status !== "healthy");
  const active = activeZone ? zonesById.get(activeZone) : undefined;
  const fieldTone = scoreTone(data.field_score);
  const askText = t("drone.askMessage", {
    zones: flagged.map((zone) => zoneName(zone.zone)).join(", "),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-4xl font-bold sm:text-5xl">{t("drone.title")}</h1>
      {demo ? <DemoBadge /> : null}

      <section className="card-soft p-4 sm:p-6">
        <div
          role="group"
          aria-label={`${t("drone.original")} / ${t("drone.heatmap")}`}
          className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1 md:hidden"
        >
          {(["original", "heatmap"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={pane === option}
              onClick={() => setPane(option)}
              className={cn(
                "min-h-12 cursor-pointer rounded-xl px-2 text-base font-semibold focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                pane === option ? "bg-card shadow-soft" : "text-muted-foreground",
              )}
            >
              {t(`drone.${option}`)}
            </button>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <figure className={cn(pane === "original" ? "block" : "hidden", "md:block")}>
            <figcaption className="mb-2 hidden text-lg font-semibold md:block">
              {t("drone.original")} · {t("drone.zonesTitle")}
            </figcaption>
            <div
              className="relative overflow-hidden rounded-2xl border border-border bg-muted"
              style={{ aspectRatio }}
            >
              {originalUrl ? (
                <img
                  src={originalUrl}
                  alt={t("drone.photoAlt")}
                  className="absolute inset-0 size-full object-cover"
                  onLoad={(event) => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    if (naturalWidth > 0 && naturalHeight > 0) {
                      setAspectRatio(naturalWidth / naturalHeight);
                    }
                  }}
                />
              ) : null}
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
                {ZONE_ORDER.map((id) => {
                  const zone = zonesById.get(id);
                  const isActive = activeZone === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={isActive}
                      aria-label={
                        zone
                          ? t("drone.zoneLabel", {
                              zone: t(`zone.${id}`),
                              status: t(`status.${zone.status}`),
                              score: Math.round(zone.score),
                            })
                          : t(`zone.${id}`)
                      }
                      onClick={() => setActiveZone(isActive ? null : id)}
                      className={cn(
                        "group flex cursor-pointer items-center justify-center border border-background/70 focus-visible:outline-hidden",
                        zone ? ZONE_FILL[zone.status] : "",
                        isActive ? "ring-4 ring-background ring-inset" : "",
                      )}
                    >
                      {zone ? (
                        <span
                          className={cn(
                            "rounded-full bg-card px-2.5 py-1 text-base font-bold shadow-soft transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100",
                            isActive ? "opacity-100" : "opacity-0",
                          )}
                        >
                          {Math.round(zone.score)}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </figure>

          <figure className={cn(pane === "heatmap" ? "block" : "hidden", "md:block")}>
            <figcaption className="mb-2 hidden text-lg font-semibold md:block">
              {t("drone.heatmap")}
            </figcaption>
            <div
              className="relative overflow-hidden rounded-2xl border border-border bg-muted"
              style={{ aspectRatio }}
            >
              {data.heatmap_png_base64 ? (
                <img
                  src={`data:image/png;base64,${data.heatmap_png_base64}`}
                  alt={t("drone.heatmapAlt")}
                  className="absolute inset-0 size-full object-fill"
                />
              ) : null}
            </div>
          </figure>
        </div>

        <div className="mt-4 flex min-h-10 flex-wrap items-center gap-x-3 gap-y-2 text-base">
          {active && activeZone ? (
            <>
              <span className="text-lg font-semibold">{t(`zone.${activeZone}`)}</span>
              <StatusPill tone={active.status}>{t(`status.${active.status}`)}</StatusPill>
              <span className="font-semibold">{Math.round(active.score)} / 100</span>
            </>
          ) : (
            <span className="text-muted-foreground">{t("drone.zonesHint")}</span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(["healthy", "watch", "problem"] as const).map((status) => (
            <StatusPill key={status} tone={status}>
              {t(`status.${status}`)}
            </StatusPill>
          ))}
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section className="card-soft p-4 sm:p-6">
          <h2 className="text-xl font-semibold">{t("drone.fieldScore")}</h2>
          <p className="mt-2 font-display text-6xl font-bold">
            {Math.round(data.field_score)}
            <span className="text-2xl text-muted-foreground"> / 100</span>
          </p>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div
              className={cn("h-full rounded-full", SCORE_BAR[fieldTone])}
              style={{ width: `${Math.max(0, Math.min(100, data.field_score))}%` }}
            />
          </div>
          <div className="mt-4">
            <StatusPill tone={fieldTone}>{t(`status.${fieldTone}`)}</StatusPill>
          </div>
        </section>

        <section className="card-soft p-4 sm:p-6">
          <h2 className="text-xl font-semibold">{t("drone.summary")}</h2>
          <p className="mt-3 text-lg leading-relaxed">{data.summary}</p>
        </section>
      </div>

      <section className="card-soft p-4 sm:p-6">
        <h2 className="text-xl font-semibold">{t("drone.flagged")}</h2>
        {data.zone_advice.length === 0 ? (
          <p className="mt-3 text-lg text-muted-foreground">{t("drone.noFlagged")}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {data.zone_advice.map((item) => {
              const id = zoneId(item.zone);
              const zone = id ? zonesById.get(id) : undefined;
              return (
                <li key={item.zone} className="rounded-2xl border border-border bg-background p-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <h3 className="font-sans text-lg font-bold">{zoneName(item.zone)}</h3>
                    {zone ? (
                      <StatusPill tone={zone.status}>
                        {t(`status.${zone.status}`)} · {Math.round(zone.score)}
                      </StatusPill>
                    ) : null}
                  </div>
                  <p className="mt-2 text-lg leading-relaxed">{item.advice}</p>
                </li>
              );
            })}
          </ul>
        )}
        {flagged.length > 0 ? (
          <Button asChild size="xl" variant="whatsapp" className="mt-5 w-full">
            <a href={whatsappShareUrl(askText)} target="_blank" rel="noreferrer">
              <Send aria-hidden="true" />
              {t("drone.askFarmers")}
            </a>
          </Button>
        ) : null}
      </section>

      <WeatherStrip weather={data.weather} highlightIndex={-1} />

      <Button type="button" size="xl" variant="outline" className="w-full" onClick={onReset}>
        <RotateCcw aria-hidden="true" />
        {t("drone.checkAnother")}
      </Button>
    </div>
  );
}
