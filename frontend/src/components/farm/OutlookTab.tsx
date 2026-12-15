import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bug, CloudSun, LineChart as LineIcon, Plus, Thermometer, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Field, inputClass, selectClass } from "@/components/Field";
import { Empty, InlineError, Loading } from "@/components/QueryState";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/i18n/LanguageContext";
import { api, type Farm, type Severity3 } from "@/lib/backend";
import { formatDate, numOrNull, round, strOrNull } from "@/lib/format";
import { RISK_TONE } from "@/lib/tones";

export function OutlookTab({ farm }: { farm: Farm }) {
  return (
    <div className="space-y-4">
      <ClimateOutlook farm={farm} />
      <RecentRain farm={farm} />
      <Outbreaks farm={farm} />
    </div>
  );
}

const outlookTone = (text: string | null) =>
  text?.startsWith("wetter")
    ? ("healthy" as const)
    : text?.startsWith("drier")
      ? ("problem" as const)
      : ("neutral" as const);

function ClimateOutlook({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const o = useQuery({
    queryKey: ["outlook", farm.id],
    queryFn: () => api.outlook(farm.latitude, farm.longitude),
    staleTime: 3_600_000,
  });
  const s = o.data?.seasonal_forecast;
  const tr = o.data?.climate_trend;
  const p = o.data?.climate_projection;
  return (
    <>
      <section className="card-soft p-4 sm:p-6">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <CloudSun className="size-6 text-primary" aria-hidden="true" />
          {t("outlook.seasonal")}
        </h2>
        {o.isPending ? <Loading label={t("outlook.loading")} /> : null}
        {o.isError ? <InlineError error={o.error} onRetry={() => void o.refetch()} /> : null}
        {s ? (
          <>
            <ul className="mt-3 space-y-2">
              {s.months.map((m) => (
                <li
                  key={m.month}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3"
                >
                  <span className="w-28 text-lg font-semibold">
                    {new Date(`${m.month}-01T00:00:00`).toLocaleDateString(
                      language === "sw" ? "sw-KE" : "en-KE",
                      { month: "short", year: "numeric" },
                    )}
                  </span>
                  <StatusPill tone={outlookTone(m.rain_outlook)}>
                    {t("outlook.rain", {
                      mm: round(m.rain_mm, 0),
                      normal: round(m.rain_normal_mm, 0),
                    })}
                  </StatusPill>
                  <span className="text-base text-muted-foreground">
                    {m.rain_outlook} · {m.temp_outlook} ({(m.temp_anomaly_c ?? 0) > 0 ? "+" : ""}
                    {round(m.temp_anomaly_c)}°C)
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-muted-foreground">{s.note}</p>
            <p className="text-xs text-muted-foreground">{s.source.attribution}</p>
          </>
        ) : null}
      </section>

      {tr ? (
        <section className="card-soft p-4 sm:p-6">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <LineIcon className="size-6 text-primary" aria-hidden="true" />
            {t("outlook.trend", { period: tr.period })}
          </h2>
          <p className="mt-2 text-lg">
            {t("outlook.trendText", {
              temp: tr.temp_trend_c_per_decade,
              from: tr.temp_c.first_10_years,
              to: tr.temp_c.last_10_years,
              rainFrom: tr.annual_rain_mm.first_10_years,
              rainTo: tr.annual_rain_mm.last_10_years,
            })}
          </p>
          <div className="mt-3 h-56 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={tr.years} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                <YAxis domain={["auto", "auto"]} tick={{ fontSize: 12 }} unit="°" />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="temp_c"
                  name="°C"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-muted-foreground">{tr.source.attribution}</p>
        </section>
      ) : null}

      {p ? (
        <section className="card-soft p-4 sm:p-6">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Thermometer className="size-6 text-primary" aria-hidden="true" />
            {t("outlook.projection", { future: p.future })}
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-gold-soft p-3">
              <p className="text-sm text-muted-foreground">{t("outlook.warming")}</p>
              <p className="font-display text-3xl font-bold">+{p.temp_change_c.average}°C</p>
              <p className="text-sm text-muted-foreground">
                {t("outlook.range", { low: p.temp_change_c.low, high: p.temp_change_c.high })}
              </p>
            </div>
            {p.rain_change_pct ? (
              <div className="rounded-xl bg-sky-soft p-3">
                <p className="text-sm text-muted-foreground">{t("outlook.rainChange")}</p>
                <p className="font-display text-3xl font-bold">
                  {p.rain_change_pct.average > 0 ? "+" : ""}
                  {p.rain_change_pct.average}%
                </p>
                <p className="text-sm text-muted-foreground">
                  {t("outlook.range", {
                    low: `${p.rain_change_pct.low}%`,
                    high: `${p.rain_change_pct.high}%`,
                  })}
                </p>
              </div>
            ) : null}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("outlook.vs", { baseline: p.baseline, scenario: p.scenario })} {p.note}
          </p>
          <p className="text-xs text-muted-foreground">{p.source.attribution}</p>
        </section>
      ) : null}
      {o.data && o.data.errors.length > 0 ? (
        <InlineError error={new Error(o.data.errors.join(" "))} />
      ) : null}
    </>
  );
}

function RecentRain({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const end = new Date();
  end.setDate(end.getDate() - 1);
  const start = new Date(end);
  start.setDate(start.getDate() - 59);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const h = useQuery({
    queryKey: ["history", farm.id, iso(end)],
    queryFn: () => api.climateHistory(farm.latitude, farm.longitude, iso(start), iso(end)),
    staleTime: 3_600_000,
  });
  const total = h.data?.days.reduce((sum, d) => sum + (d.precipitation_mm ?? 0), 0);
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="text-xl font-semibold">{t("history.title")}</h2>
      {h.isPending ? <Loading /> : null}
      {h.isError ? <InlineError error={h.error} onRetry={() => void h.refetch()} /> : null}
      {h.data ? (
        <>
          <p className="mt-2 text-lg">
            {t("history.total", {
              mm: round(total, 0),
              from: formatDate(h.data.start, language),
              to: formatDate(h.data.end, language),
            })}
          </p>
          <div className="mt-3 h-44 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={h.data.days.map((d) => ({
                  date: d.date.slice(5),
                  rain: d.precipitation_mm ?? 0,
                }))}
                margin={{ top: 8, right: 8, bottom: 0, left: -16 }}
              >
                <XAxis dataKey="date" tick={{ fontSize: 11 }} interval={9} />
                <YAxis tick={{ fontSize: 12 }} unit="mm" />
                <Tooltip />
                <Bar dataKey="rain" name="mm" fill="var(--sky)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-muted-foreground">{h.data.source.attribution}</p>
        </>
      ) : null}
    </section>
  );
}

function Outbreaks({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const mine = useQuery({
    queryKey: ["outbreaks", farm.id],
    queryFn: () => api.outbreaks(farm.id),
  });
  const nearby = useQuery({
    queryKey: ["outbreaks-nearby", farm.id],
    queryFn: () => api.outbreaksNearby(farm.latitude, farm.longitude, 30, 30),
  });
  const problems = useQuery({
    queryKey: ["problems"],
    queryFn: api.knownProblems,
    staleTime: Infinity,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["outbreaks", farm.id] });
    void qc.invalidateQueries({ queryKey: ["outbreaks-nearby", farm.id] });
    void qc.invalidateQueries({ queryKey: ["disease-risk", farm.id] });
  };
  const [crop, setCrop] = useState("");
  const [problem, setProblem] = useState("");
  const [severity, setSeverity] = useState<Severity3>("medium");
  const [pct, setPct] = useState("");
  const [notes, setNotes] = useState("");
  const report = useMutation({
    mutationFn: () =>
      api.reportOutbreak(farm.id, {
        crop,
        problem,
        severity,
        affected_pct: numOrNull(pct),
        notes: strOrNull(notes),
      }),
    onSuccess: () => {
      setProblem("");
      setPct("");
      setNotes("");
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteOutbreak(farm.id, id),
    onSuccess: refresh,
  });
  const others = nearby.data?.reports.filter((r) => !mine.data?.some((m) => m.id === r.id)) ?? [];

  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Bug className="size-6 text-primary" aria-hidden="true" />
        {t("outbreak.title")}
      </h2>
      <p className="mt-1 text-base text-muted-foreground">{t("outbreak.intro")}</p>

      <h3 className="mt-4 text-lg font-semibold">{t("outbreak.nearby")}</h3>
      <div className="mt-2 space-y-2">
        {nearby.isPending ? <Loading /> : null}
        {nearby.isError ? (
          <InlineError error={nearby.error} onRetry={() => void nearby.refetch()} />
        ) : null}
        {nearby.data && others.length === 0 ? <Empty>{t("outbreak.noneNearby")}</Empty> : null}
        {others.map((r) => (
          <article
            key={r.id}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3 text-base"
          >
            <StatusPill tone={RISK_TONE[r.severity] ?? "neutral"}>
              {t(`level.${r.severity}`)}
            </StatusPill>
            <span className="font-semibold">{r.problem}</span>
            <span className="text-muted-foreground">
              {r.crop} · {t("outbreak.km", { km: r.distance_km })} ·{" "}
              {formatDate(r.observed_on, language)}
            </span>
          </article>
        ))}
      </div>

      <h3 className="mt-5 text-lg font-semibold">{t("outbreak.report")}</h3>
      <form
        className="mt-2 grid gap-3 rounded-xl bg-muted p-3 sm:grid-cols-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          report.mutate();
        }}
      >
        <Field id="ob-crop" label={t("crops.crop")}>
          <Input
            id="ob-crop"
            required
            value={crop}
            onChange={(e) => setCrop(e.target.value)}
            className={inputClass}
            placeholder="maize"
          />
        </Field>
        <Field id="ob-problem" label={t("outbreak.problem")} hint={t("outbreak.problemHint")}>
          <Input
            id="ob-problem"
            required
            list="problem-options"
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
            className={inputClass}
          />
        </Field>
        <datalist id="problem-options">
          {problems.data?.problems.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
        <Field id="ob-severity" label={t("outbreak.severity")}>
          <select
            id="ob-severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as Severity3)}
            className={selectClass}
          >
            {(["low", "medium", "high"] as const).map((s) => (
              <option key={s} value={s}>
                {t(`level.${s}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field id="ob-pct" label={t("outbreak.affected")}>
          <Input
            id="ob-pct"
            type="number"
            min="0"
            max="100"
            value={pct}
            onChange={(e) => setPct(e.target.value)}
            className={inputClass}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field id="ob-notes" label={t("farm.notes")}>
            <Input
              id="ob-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        {report.isError ? (
          <div className="sm:col-span-2">
            <InlineError error={report.error} />
          </div>
        ) : null}
        <Button type="submit" size="xl" className="sm:col-span-2" disabled={report.isPending}>
          <Plus aria-hidden="true" />
          {t("outbreak.submit")}
        </Button>
      </form>

      <h3 className="mt-5 text-lg font-semibold">{t("outbreak.mine")}</h3>
      <div className="mt-2 space-y-2">
        {mine.data?.length === 0 ? <Empty>{t("outbreak.noneMine")}</Empty> : null}
        {mine.data?.map((r) => (
          <article
            key={r.id}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3 text-base"
          >
            <StatusPill tone={RISK_TONE[r.severity] ?? "neutral"}>
              {t(`level.${r.severity}`)}
            </StatusPill>
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{r.problem}</span>{" "}
              <span className="text-muted-foreground">
                · {r.crop}
                {r.affected_pct !== null ? ` · ${r.affected_pct}%` : ""} ·{" "}
                {formatDate(r.observed_on, language)}
              </span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("common.delete")}
              onClick={() => remove.mutate(r.id)}
            >
              <Trash2 className="text-status-problem" aria-hidden="true" />
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}
