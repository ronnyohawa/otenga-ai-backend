import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, Bug, Droplets, Satellite, Sparkles, Sun, Thermometer, Wind } from "lucide-react";
import { useState } from "react";

import { AuthImage } from "@/components/AuthImage";
import { selectClass } from "@/components/Field";
import { Empty, InlineError, Loading } from "@/components/QueryState";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { WeatherStrip } from "@/components/WeatherStrip";
import { useLanguage } from "@/i18n/LanguageContext";
import { forecastToWeather } from "@/lib/api";
import { api, ApiError, type Farm } from "@/lib/backend";
import { formatDate, formatDateTime, round } from "@/lib/format";
import { RISK_TONE, SMS_TONE } from "@/lib/tones";

export function OverviewTab({ farm }: { farm: Farm }) {
  return (
    <div className="space-y-4">
      <WeatherNow farm={farm} />
      <Forecast farm={farm} />
      <AlertsCard farm={farm} />
      <DiseaseRiskCard farm={farm} />
      <SatelliteCard farm={farm} />
      <AnalysisCta farm={farm} />
    </div>
  );
}

function WeatherNow({ farm }: { farm: Farm }) {
  const { t } = useLanguage();
  const now = useQuery({
    queryKey: ["current", farm.id],
    queryFn: () => api.currentWeather(farm.latitude, farm.longitude),
  });
  const air = useQuery({
    queryKey: ["air", farm.id],
    queryFn: () => api.airQuality(farm.latitude, farm.longitude),
  });
  const c = now.data?.conditions;
  const stat = (Icon: typeof Sun, label: string, value: string) => (
    <div className="rounded-xl bg-sky-soft p-3">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Icon className="size-4" aria-hidden="true" />
        {label}
      </p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="text-xl font-semibold">{t("overview.now")}</h2>
      {now.isPending ? <Loading /> : null}
      {now.isError ? <InlineError error={now.error} onRetry={() => void now.refetch()} /> : null}
      {c ? (
        <>
          <p className="mt-2 font-display text-4xl font-bold">
            {round(c.temperature_c, 0)}°C{" "}
            <span className="text-2xl font-semibold text-muted-foreground">{c.description}</span>
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {stat(Thermometer, t("overview.feelsLike"), `${round(c.feels_like_c, 0)}°C`)}
            {stat(Droplets, t("overview.humidity"), `${round(c.humidity_pct, 0)}%`)}
            {stat(Wind, t("overview.wind"), `${round(c.wind_speed_kmh, 0)} km/h`)}
            {stat(Sun, t("overview.uv"), round(c.uv_index, 0))}
          </div>
        </>
      ) : null}
      {air.data ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-base">
          <span className="text-muted-foreground">{t("overview.air")}:</span>
          <StatusPill
            tone={
              (air.data.us_aqi ?? 0) <= 50
                ? "healthy"
                : (air.data.us_aqi ?? 0) <= 100
                  ? "watch"
                  : "problem"
            }
          >
            AQI {air.data.us_aqi} · {air.data.us_aqi_category}
          </StatusPill>
        </p>
      ) : null}
      {now.data ? (
        <p className="mt-3 text-xs text-muted-foreground">{now.data.source.attribution}</p>
      ) : null}
    </section>
  );
}

function Forecast({ farm }: { farm: Farm }) {
  const forecast = useQuery({
    queryKey: ["forecast", farm.id],
    queryFn: () => api.forecast(farm.latitude, farm.longitude, 7),
  });
  if (forecast.isPending) return <Loading />;
  if (forecast.isError)
    return <InlineError error={forecast.error} onRetry={() => void forecast.refetch()} />;
  return (
    <WeatherStrip
      weather={forecastToWeather(forecast.data, farm.location_name ?? farm.name)}
      highlightIndex={-1}
    />
  );
}

function AlertsCard({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const preview = useQuery({
    queryKey: ["alerts-preview", farm.id],
    queryFn: () => api.alertsPreview(farm.id),
  });
  const history = useQuery({
    queryKey: ["alerts", farm.id],
    queryFn: () => api.alerts(farm.id, 10),
  });
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Bell className="size-6 text-primary" aria-hidden="true" />
        {t("alerts.today")}
      </h2>
      <p className="mt-1 text-base text-muted-foreground">{t("alerts.todayHint")}</p>
      <div className="mt-3 space-y-2">
        {preview.isPending ? <Loading /> : null}
        {preview.isError ? (
          <InlineError error={preview.error} onRetry={() => void preview.refetch()} />
        ) : null}
        {preview.data?.alerts.length === 0 ? <Empty>{t("alerts.noneToday")}</Empty> : null}
        {preview.data?.alerts.map((a) => (
          <article
            key={a.key}
            className={`rounded-xl border p-3 ${a.severity === "high" ? "border-status-problem/40 bg-status-problem/10" : "border-status-watch/50 bg-status-watch/10"}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={a.severity === "high" ? "problem" : "watch"}>
                {t(`level.${a.severity}`)}
              </StatusPill>
              {a.already_alerted ? (
                <span className="text-sm text-muted-foreground">{t("alerts.alreadySent")}</span>
              ) : null}
            </div>
            <h3 className="mt-2 text-lg font-semibold">{a.title}</h3>
            <p className="text-base">{a.message}</p>
          </article>
        ))}
        {preview.data?.sms_preview ? (
          <div className="rounded-xl bg-chat-bg p-3">
            <p className="text-sm font-semibold text-muted-foreground">
              {preview.data.would_text ? t("alerts.smsWillSend") : t("alerts.smsWontSend")}
            </p>
            <p className="mt-2 rounded-2xl rounded-tr-sm bg-chat-out px-3 py-2 text-base whitespace-pre-line">
              {preview.data.sms_preview}
            </p>
          </div>
        ) : null}
      </div>
      {history.data && history.data.length > 0 ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-base font-semibold">
            {t("alerts.history", { n: history.data.length })}
          </summary>
          <ul className="mt-2 space-y-2">
            {history.data.map((a) => (
              <li key={a.id} className="rounded-xl border border-border p-3 text-base">
                <span className="font-semibold">{a.title}</span>
                <span className="block text-sm text-muted-foreground">
                  {formatDateTime(a.created_at, language)}
                  {a.sms_status ? ` · SMS: ${a.sms_status}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function DiseaseRiskCard({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const risk = useQuery({
    queryKey: ["disease-risk", farm.id],
    queryFn: () => api.diseaseRisk(farm.id),
    retry: false,
  });
  const noCrops = risk.error instanceof ApiError && risk.error.status === 422;
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Bug className="size-6 text-primary" aria-hidden="true" />
        {t("risk.title")}
      </h2>
      <p className="mt-1 text-base text-muted-foreground">
        {risk.data?.period ? t("risk.period", { period: risk.data.period }) : t("risk.hint")}
      </p>
      <div className="mt-3 space-y-2">
        {risk.isPending ? <Loading /> : null}
        {noCrops ? (
          <Empty>{t("risk.noCrops")}</Empty>
        ) : risk.isError ? (
          <InlineError error={risk.error} onRetry={() => void risk.refetch()} />
        ) : null}
        {risk.data?.risks.map((r) => (
          <article key={r.id} className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={RISK_TONE[r.risk] ?? "neutral"}>{t(`level.${r.risk}`)}</StatusPill>
              <h3 className="text-lg font-semibold">{r.name}</h3>
              <span className="text-sm text-muted-foreground">{r.crops.join(", ")}</span>
            </div>
            {r.favourable_days.length > 0 ? (
              <p className="mt-1 text-base">
                {t("risk.days", {
                  from: formatDate(r.favourable_days[0], language),
                  to: formatDate(r.favourable_days[r.favourable_days.length - 1], language),
                })}
              </p>
            ) : null}
            {r.risk !== "low" ? (
              <p className="mt-1 text-base text-muted-foreground">{r.advice}</p>
            ) : null}
            {r.nearby_reports > 0 ? (
              <p className="mt-1 text-sm font-semibold">
                {t("risk.nearby", { n: r.nearby_reports })}
              </p>
            ) : null}
          </article>
        ))}
        {risk.data?.nearby_outbreaks.map((o) => (
          <p key={o.problem} className="rounded-xl bg-gold-soft p-3 text-base">
            {t("outbreak.nearbySummary", { problem: o.problem, n: o.reports, km: o.nearest_km })}
          </p>
        ))}
        {risk.data ? <p className="text-sm text-muted-foreground">{risk.data.note}</p> : null}
      </div>
    </section>
  );
}

function SatelliteCard({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const layers = useQuery({
    queryKey: ["layers"],
    queryFn: api.satelliteLayers,
    staleTime: 3_600_000,
  });
  const [layer, setLayer] = useState("true_color");
  const [size, setSize] = useState(20);
  const [date, setDate] = useState<string | null>(null);
  const info = layers.data?.layers.find((l) => l.id === layer);
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Satellite className="size-6 text-primary" aria-hidden="true" />
        {t("satellite.title")}
      </h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <select
          aria-label={t("satellite.layer")}
          value={layer}
          onChange={(e) => setLayer(e.target.value)}
          className={selectClass}
        >
          {(layers.data?.layers ?? [{ id: "true_color", title: "True color" }]).map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
        <select
          aria-label={t("satellite.area")}
          value={size}
          onChange={(e) => setSize(Number(e.target.value))}
          className={selectClass}
        >
          {[10, 20, 50, 100, 300].map((km) => (
            <option key={km} value={km}>
              {t("satellite.km", { km })}
            </option>
          ))}
        </select>
      </div>
      <AuthImage
        load={() =>
          api.satelliteImage({
            lat: farm.latitude,
            lon: farm.longitude,
            layer,
            size_km: size,
            width: 640,
          })
        }
        onMeta={(h) => setDate(h.get("X-Imagery-Date"))}
        alt={info?.title ?? layer}
        className="mt-3 aspect-square w-full rounded-xl object-cover"
        deps={[farm.id, layer, size]}
      />
      {info ? <p className="mt-2 text-base text-muted-foreground">{info.description}</p> : null}
      <p className="mt-1 text-sm text-muted-foreground">
        {date ? t("satellite.date", { date: formatDate(date, language) }) : null}{" "}
        {layers.data?.source.attribution}
      </p>
    </section>
  );
}

function AnalysisCta({ farm }: { farm: Farm }) {
  const { t } = useLanguage();
  return (
    <section className="rounded-[1.25rem] border-2 border-gold bg-gold-soft p-4 shadow-soft sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Sparkles className="size-6" aria-hidden="true" />
        {t("analysis.ctaTitle")}
      </h2>
      <p className="mt-2 text-lg">{t("analysis.ctaText")}</p>
      <Button asChild size="xl" className="mt-4 w-full sm:w-auto">
        <Link to="/farms/$farmId" params={{ farmId: farm.id }} search={{ tab: "analysis" }}>
          <Sparkles aria-hidden="true" />
          {t("analysis.start")}
        </Link>
      </Button>
    </section>
  );
}
