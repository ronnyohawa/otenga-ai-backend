import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  CalendarCheck,
  Camera,
  FileText,
  ListChecks,
  LogIn,
  RotateCcw,
  ScanSearch,
} from "lucide-react";
import { useEffect, useState } from "react";

import { CropPicker } from "@/components/CropPicker";
import { DemoBadge } from "@/components/DemoBadge";
import { EagleLoader } from "@/components/EagleLoader";
import { ErrorCard } from "@/components/ErrorCard";
import { FarmerMessage } from "@/components/FarmerMessage";
import { LocationPicker, type FarmLocation } from "@/components/LocationPicker";
import { PhotoPicker } from "@/components/PhotoPicker";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { StepCard } from "@/components/StepCard";
import { Button } from "@/components/ui/button";
import { selectClass } from "@/components/Field";
import { WeatherStrip } from "@/components/WeatherStrip";
import { useLanguage } from "@/i18n/LanguageContext";
import { diagnoseCrop, type ApiResult, type DiagnoseResponse, type Severity } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { api, errorMessage } from "@/lib/backend";
import type { CropId } from "@/lib/crops";
import { compressImage } from "@/lib/image";
import { findActionDayIndex } from "@/lib/weather";

export const Route = createFileRoute("/diagnose")({
  head: () => ({
    meta: [
      { title: "Check my crop — Otenga AI" },
      {
        name: "description",
        content:
          "Take a photo of a sick crop, pick the crop and your location, and get a diagnosis with advice timed to the weather.",
      },
      { property: "og:title", content: "Check my crop — Otenga AI" },
      {
        property: "og:description",
        content:
          "Take a photo of a sick crop, pick the crop and your location, and get a diagnosis with advice timed to the weather.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DiagnosePage,
});

type View =
  | { kind: "form" }
  | { kind: "loading" }
  | { kind: "error"; message: string | null }
  | { kind: "result"; result: ApiResult<DiagnoseResponse> };

const SEVERITY_TONE: Record<Severity, Tone> = {
  none: "healthy",
  low: "watch",
  medium: "watch",
  high: "problem",
};

function DiagnosePage() {
  const { t, language } = useLanguage();
  const [photo, setPhoto] = useState<File | null>(null);
  const [crop, setCrop] = useState<CropId | null>(null);
  const [location, setLocation] = useState<FarmLocation | null>(null);
  const [view, setView] = useState<View>({ kind: "form" });
  const { user } = useAuth();
  const farms = useQuery({ queryKey: ["farms"], queryFn: api.farms, enabled: user !== null });
  const [farmId, setFarmId] = useState<string>("");
  const farm = farms.data?.find((f) => f.id === farmId);
  const live = user !== null && (farms.data?.length ?? 0) > 0;

  // Signed-in farmers diagnose against one of their farms; default to the first.
  useEffect(() => {
    const first = farms.data?.[0];
    if (!farmId && first) setFarmId(first.id);
  }, [farms.data, farmId]);
  useEffect(() => {
    if (farm) setLocation({ lat: farm.latitude, lon: farm.longitude, county: farm.location_name });
  }, [farm]);

  const ready = photo !== null && crop !== null && location !== null;

  function show(next: View) {
    setView(next);
    window.scrollTo({ top: 0 });
  }

  async function analyse() {
    if (!photo || !crop || !location) return;
    show({ kind: "loading" });
    try {
      const image = await compressImage(photo);
      const result = await diagnoseCrop({
        image,
        crop,
        lat: location.lat,
        lon: location.lon,
        language,
        ...(live && farm ? { farmId: farm.id, placeName: farm.location_name ?? farm.name } : {}),
      });
      show({ kind: "result", result });
    } catch (error) {
      show({ kind: "error", message: live ? errorMessage(error) : null });
    }
  }

  function startOver(keepChoices: boolean) {
    setPhoto(null);
    if (!keepChoices) setCrop(null);
    show({ kind: "form" });
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      {view.kind === "loading" ? (
        <EagleLoader text={live ? t("diagnose.loadingLive") : t("diagnose.loading")} />
      ) : null}

      {view.kind === "error" ? (
        <ErrorCard
          message={view.message ?? t("common.errorPhoto")}
          onRetry={() => show({ kind: "form" })}
        />
      ) : null}

      {view.kind === "form" ? (
        <>
          <h1 className="text-4xl font-bold sm:text-5xl">{t("diagnose.title")}</h1>
          <p className="mt-2 text-lg text-muted-foreground">{t("diagnose.intro")}</p>

          <div className="mt-6 space-y-4">
            <StepCard number={1} title={t("photo.title")}>
              <PhotoPicker
                id="crop-photo"
                file={photo}
                onChange={setPhoto}
                useCamera
                tip={t("photo.tip")}
                pickLabel={t("photo.take")}
                changeLabel={t("photo.change")}
                alt={t("photo.alt")}
              />
            </StepCard>
            <StepCard number={2} title={t("crop.title")}>
              <CropPicker value={crop} onChange={setCrop} />
            </StepCard>
            {live ? (
              <StepCard number={3} title={t("diagnose.whichFarm")}>
                <select
                  aria-label={t("diagnose.whichFarm")}
                  value={farmId}
                  onChange={(e) => setFarmId(e.target.value)}
                  className={selectClass}
                >
                  {farms.data?.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                      {f.location_name ? ` · ${f.location_name}` : ""}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-base text-muted-foreground">{t("diagnose.liveHint")}</p>
              </StepCard>
            ) : (
              <StepCard number={3} title={t("location.title")}>
                <LocationPicker id="farm-county" value={location} onChange={setLocation} />
                <p className="mt-3 flex flex-wrap items-center gap-2 text-base text-muted-foreground">
                  {user ? t("diagnose.addFarmForLive") : t("diagnose.signInForLive")}
                  <Link
                    to={user ? "/farms" : "/login"}
                    className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    <LogIn className="size-4" aria-hidden="true" />
                    {user ? t("farm.add") : t("auth.signIn")}
                  </Link>
                </p>
              </StepCard>
            )}
          </div>

          <div className="mt-6">
            <Button type="button" size="xl" className="w-full" disabled={!ready} onClick={analyse}>
              <ScanSearch aria-hidden="true" />
              {t("diagnose.analyse")}
            </Button>
            {!ready ? (
              <p className="mt-3 text-center text-base text-muted-foreground">
                {t("diagnose.missing")}
              </p>
            ) : null}
          </div>
        </>
      ) : null}

      {view.kind === "result" ? (
        <DiagnoseResult
          result={view.result}
          onRetake={() => startOver(true)}
          onReset={() => startOver(false)}
        />
      ) : null}
    </div>
  );
}

function DiagnoseResult({
  result,
  onRetake,
  onReset,
}: {
  result: ApiResult<DiagnoseResponse>;
  onRetake: () => void;
  onReset: () => void;
}) {
  const { t } = useLanguage();
  const { data, demo } = result;

  if (data.needs_better_photo) {
    return (
      <div className="space-y-4">
        {demo ? <DemoBadge /> : null}
        <section className="card-soft p-6 text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-gold-soft">
            <Camera className="size-8" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-3xl font-bold">{t("diagnose.betterPhotoTitle")}</h1>
          <p className="mt-2 text-lg text-muted-foreground">{t("diagnose.betterPhotoText")}</p>
          <Button type="button" size="xl" className="mt-6 w-full sm:w-auto" onClick={onRetake}>
            <Camera aria-hidden="true" />
            {t("diagnose.takeAnother")}
          </Button>
        </section>
      </div>
    );
  }

  const severity: Severity = data.issue_found ? data.severity : "none";

  return (
    <div className="space-y-4">
      {demo ? <DemoBadge /> : null}

      <section className="card-soft p-4 sm:p-6">
        <p className="text-sm font-bold tracking-wide text-muted-foreground uppercase">
          {t("diagnose.resultTitle")}
        </p>
        <h1 className="mt-1 text-3xl font-bold sm:text-4xl">
          {data.diagnosis || t("diagnose.noIssue")}
        </h1>
        <div className="mt-4 flex flex-wrap gap-2">
          <StatusPill tone={SEVERITY_TONE[severity] ?? "neutral"}>
            {t("diagnose.severity")}: {t(`level.${severity}`)}
          </StatusPill>
          <StatusPill tone="neutral">
            {t("diagnose.confidence")}: {t(`level.${data.confidence}`)}
          </StatusPill>
        </div>
      </section>

      <section className="card-soft p-4 sm:p-6">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <ListChecks className="size-6 text-primary" aria-hidden="true" />
          {t("diagnose.whatToDo")}
        </h2>
        <p className="mt-3 text-lg leading-relaxed">{data.action}</p>
      </section>

      <section className="rounded-[1.25rem] border-2 border-gold bg-gold-soft p-4 shadow-soft sm:p-6">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <CalendarCheck className="size-6" aria-hidden="true" />
          {t("diagnose.whenToDo")}
        </h2>
        <p className="mt-3 font-display text-3xl font-bold">{data.best_day_to_act}</p>
        <p className="mt-2 text-lg leading-relaxed">{data.weather_reasoning}</p>
      </section>

      <WeatherStrip
        weather={data.weather}
        highlightIndex={findActionDayIndex(data.best_day_to_act, data.weather.days)}
      />

      <FarmerMessage text={data.farmer_message} />

      {data.analysis_id && data.farm_id ? (
        <Button asChild size="xl" className="w-full">
          <Link
            to="/analysis/$farmId/$analysisId"
            params={{ farmId: data.farm_id, analysisId: data.analysis_id }}
          >
            <FileText aria-hidden="true" />
            {t("diagnose.fullReport")}
          </Link>
        </Button>
      ) : null}

      <Button type="button" size="xl" variant="outline" className="w-full" onClick={onReset}>
        <RotateCcw aria-hidden="true" />
        {t("diagnose.checkAnother")}
      </Button>
    </div>
  );
}
