import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Layers, Plus, Sprout, Trash2, Wheat } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Field, inputClass, selectClass } from "@/components/Field";
import { Empty, InlineError, Loading } from "@/components/QueryState";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/i18n/LanguageContext";
import { api, type CropStatus, type Farm } from "@/lib/backend";
import { formatDate, numOrNull, round, strOrNull, todayIso } from "@/lib/format";
import { RATING_TONE } from "@/lib/tones";

const CROP_STATUSES: CropStatus[] = ["planned", "growing", "harvested", "failed"];

export function CropsSoilTab({ farm }: { farm: Farm }) {
  return (
    <div className="space-y-4">
      <CropsCard farm={farm} />
      <RecommendationsCard farm={farm} />
      <SoilTestsCard farm={farm} />
      <SoilMapCard farm={farm} />
    </div>
  );
}

function CropsCard({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const crops = useQuery({ queryKey: ["crops", farm.id], queryFn: () => api.crops(farm.id) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["crops", farm.id] });
    void qc.invalidateQueries({ queryKey: ["disease-risk", farm.id] });
    void qc.invalidateQueries({ queryKey: ["alerts-preview", farm.id] });
  };
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: CropStatus }) =>
      api.updateCrop(farm.id, id, { status }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteCrop(farm.id, id),
    onSuccess: refresh,
  });
  const [adding, setAdding] = useState(false);
  const [crop, setCrop] = useState("");
  const [variety, setVariety] = useState("");
  const [area, setArea] = useState("");
  const [planted, setPlanted] = useState("");
  const [harvest, setHarvest] = useState("");
  const add = useMutation({
    mutationFn: () =>
      api.addCrop(farm.id, {
        crop: crop.trim(),
        variety: strOrNull(variety),
        area_ha: numOrNull(area),
        planted_on: strOrNull(planted),
        expected_harvest_on: strOrNull(harvest),
        status: planted && planted <= todayIso() ? "growing" : "planned",
      }),
    onSuccess: () => {
      setAdding(false);
      setCrop("");
      setVariety("");
      setArea("");
      setPlanted("");
      setHarvest("");
      refresh();
    },
  });

  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Wheat className="size-6 text-primary" aria-hidden="true" />
        {t("crops.title")}
      </h2>
      <div className="mt-3 space-y-2">
        {crops.isPending ? <Loading /> : null}
        {crops.isError ? (
          <InlineError error={crops.error} onRetry={() => void crops.refetch()} />
        ) : null}
        {crops.data?.length === 0 ? <Empty>{t("crops.none")}</Empty> : null}
        {crops.data?.map((c) => (
          <article
            key={c.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-semibold capitalize">
                {c.crop}
                {c.variety ? (
                  <span className="font-normal text-muted-foreground"> · {c.variety}</span>
                ) : null}
              </span>
              <span className="block text-sm text-muted-foreground">
                {c.area_ha ? `${c.area_ha} ha · ` : ""}
                {c.planted_on
                  ? t("crops.planted", { date: formatDate(c.planted_on, language) })
                  : ""}
                {c.expected_harvest_on
                  ? ` · ${t("crops.harvest", { date: formatDate(c.expected_harvest_on, language) })}`
                  : ""}
              </span>
            </span>
            <select
              aria-label={t("crops.status")}
              value={c.status}
              onChange={(e) => update.mutate({ id: c.id, status: e.target.value as CropStatus })}
              className={`${selectClass} h-10 w-auto`}
            >
              {CROP_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`cropStatus.${s}`)}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("common.delete")}
              onClick={() => remove.mutate(c.id)}
            >
              <Trash2 className="text-status-problem" aria-hidden="true" />
            </Button>
          </article>
        ))}
        {update.isError ? <InlineError error={update.error} /> : null}
        {remove.isError ? <InlineError error={remove.error} /> : null}
      </div>
      {adding ? (
        <form
          className="mt-4 space-y-3 rounded-xl bg-muted p-3"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="crop-name" label={t("crops.crop")}>
              <Input
                id="crop-name"
                required
                list="crop-options"
                value={crop}
                onChange={(e) => setCrop(e.target.value)}
                className={inputClass}
                placeholder="maize"
              />
            </Field>
            <Field id="crop-variety" label={t("crops.variety")}>
              <Input
                id="crop-variety"
                value={variety}
                onChange={(e) => setVariety(e.target.value)}
                className={inputClass}
                placeholder="H614D"
              />
            </Field>
            <Field id="crop-area" label={t("farm.area")}>
              <Input
                id="crop-area"
                type="number"
                min="0"
                step="0.1"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className={inputClass}
              />
            </Field>
            <div />
            <Field id="crop-planted" label={t("crops.plantedOn")}>
              <Input
                id="crop-planted"
                type="date"
                value={planted}
                onChange={(e) => setPlanted(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field id="crop-harvest" label={t("crops.harvestOn")}>
              <Input
                id="crop-harvest"
                type="date"
                value={harvest}
                onChange={(e) => setHarvest(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <datalist id="crop-options">
            {[
              "maize",
              "beans",
              "potato",
              "tomato",
              "kale",
              "cabbage",
              "sorghum",
              "cassava",
              "coffee",
              "tea",
              "wheat",
              "sweet potato",
              "rice",
              "banana",
              "avocado",
            ].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          {add.isError ? <InlineError error={add.error} /> : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="submit" size="xl" disabled={add.isPending}>
              <Plus aria-hidden="true" />
              {t("crops.add")}
            </Button>
            <Button type="button" size="xl" variant="outline" onClick={() => setAdding(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          size="xl"
          variant="outline"
          className="mt-4 w-full"
          onClick={() => setAdding(true)}
        >
          <Plus aria-hidden="true" />
          {t("crops.add")}
        </Button>
      )}
    </section>
  );
}

function monthOptions(): { value: string; label: (lang: string) => string }[] {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return {
      value,
      label: (lang: string) =>
        d.toLocaleDateString(lang === "sw" ? "sw-KE" : "en-KE", { month: "long", year: "numeric" }),
    };
  });
}

function RecommendationsCard({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const months = monthOptions();
  const [month, setMonth] = useState(months[0]?.value ?? "");
  const recs = useQuery({
    queryKey: ["crop-recs", farm.id, month],
    queryFn: () => api.cropRecommendations(farm.id, month, 10),
  });
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Sprout className="size-6 text-primary" aria-hidden="true" />
        {t("recs.title")}
      </h2>
      <p className="mt-1 text-base text-muted-foreground">{t("recs.intro")}</p>
      <div className="mt-3">
        <Field id="recs-month" label={t("recs.month")}>
          <select
            id="recs-month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className={selectClass}
          >
            {months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label(language)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        {recs.isPending ? <Loading label={t("recs.loading")} /> : null}
        {recs.isError ? (
          <InlineError error={recs.error} onRetry={() => void recs.refetch()} />
        ) : null}
        {recs.data ? (
          <p className="text-sm text-muted-foreground">
            {t("recs.inputs", {
              ph: recs.data.inputs.soil_ph ?? "–",
              source: recs.data.inputs.soil_ph_source ?? "–",
              texture: recs.data.inputs.soil_texture ?? "–",
              elevation: round(recs.data.inputs.elevation_m, 0),
            })}
          </p>
        ) : null}
        {recs.data?.recommendations.map((c) => (
          <article key={c.crop} className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-2xl font-bold">{c.score}</span>
              <span className="text-lg font-semibold capitalize">{c.crop}</span>
              <StatusPill tone={RATING_TONE[c.rating] ?? "neutral"}>
                {t(`rating.${c.rating}`)}
              </StatusPill>
              {c.score_if_limed ? (
                <StatusPill tone="neutral">
                  {t("recs.ifLimed", { score: c.score_if_limed })}
                </StatusPill>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("recs.factors", {
                temp: c.factors.temperature,
                rain: c.factors.rainfall,
                ph: c.factors.soil_ph,
              })}
              {c.type === "perennial"
                ? ` · ${t("recs.perennial")}`
                : c.best_planting_month
                  ? ` · ${t("recs.bestMonth", { month: c.best_planting_month })}`
                  : ""}
            </p>
            {c.notes.map((n) => (
              <p key={n} className="mt-1 text-base">
                {n}
              </p>
            ))}
          </article>
        ))}
        {recs.data?.soil_advice.map((a) => (
          <p key={a} className="rounded-xl bg-gold-soft p-3 text-base">
            {a}
          </p>
        ))}
        {recs.data?.data_gaps.map((g) => (
          <p key={g} className="text-sm text-muted-foreground">
            {g}
          </p>
        ))}
        {recs.data ? <p className="text-xs text-muted-foreground">{recs.data.method}</p> : null}
      </div>
    </section>
  );
}

function SoilTestsCard({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const tests = useQuery({
    queryKey: ["soil-tests", farm.id],
    queryFn: () => api.soilTests(farm.id),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["soil-tests", farm.id] });
    void qc.invalidateQueries({ queryKey: ["crop-recs", farm.id] });
  };
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteSoilTest(farm.id, id),
    onSuccess: refresh,
  });
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({
    sampled_on: todayIso(),
    ph: "",
    organic_carbon_pct: "",
    nitrogen_pct: "",
    phosphorus_ppm: "",
    potassium_ppm: "",
    texture: "",
    lab: "",
  });
  const add = useMutation({
    mutationFn: () =>
      api.addSoilTest(farm.id, {
        sampled_on: f.sampled_on,
        ph: numOrNull(f.ph),
        organic_carbon_pct: numOrNull(f.organic_carbon_pct),
        nitrogen_pct: numOrNull(f.nitrogen_pct),
        phosphorus_ppm: numOrNull(f.phosphorus_ppm),
        potassium_ppm: numOrNull(f.potassium_ppm),
        texture: strOrNull(f.texture),
        lab: strOrNull(f.lab),
      }),
    onSuccess: () => {
      setAdding(false);
      refresh();
    },
  });
  const num = (key: keyof typeof f, label: string, step = "0.1") => (
    <Field id={`soil-${key}`} label={label}>
      <Input
        id={`soil-${key}`}
        type="number"
        step={step}
        min="0"
        value={f[key]}
        onChange={(e) => setF({ ...f, [key]: e.target.value })}
        className={inputClass}
      />
    </Field>
  );
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <FlaskConical className="size-6 text-primary" aria-hidden="true" />
        {t("soilTests.title")}
      </h2>
      <div className="mt-3 space-y-2">
        {tests.isPending ? <Loading /> : null}
        {tests.isError ? (
          <InlineError error={tests.error} onRetry={() => void tests.refetch()} />
        ) : null}
        {tests.data?.length === 0 ? <Empty>{t("soilTests.none")}</Empty> : null}
        {tests.data?.map((s) => (
          <article
            key={s.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">
                {formatDate(s.sampled_on, language)}
                {s.lab ? ` · ${s.lab}` : ""}
              </span>
              <span className="block text-sm text-muted-foreground">
                {[
                  s.ph !== null ? `pH ${s.ph}` : null,
                  s.organic_carbon_pct !== null ? `OC ${s.organic_carbon_pct}%` : null,
                  s.nitrogen_pct !== null ? `N ${s.nitrogen_pct}%` : null,
                  s.phosphorus_ppm !== null ? `P ${s.phosphorus_ppm} ppm` : null,
                  s.potassium_ppm !== null ? `K ${s.potassium_ppm} ppm` : null,
                  s.texture,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("common.delete")}
              onClick={() => remove.mutate(s.id)}
            >
              <Trash2 className="text-status-problem" aria-hidden="true" />
            </Button>
          </article>
        ))}
      </div>
      {adding ? (
        <form
          className="mt-4 space-y-3 rounded-xl bg-muted p-3"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="soil-date" label={t("soilTests.date")}>
              <Input
                id="soil-date"
                type="date"
                required
                value={f.sampled_on}
                onChange={(e) => setF({ ...f, sampled_on: e.target.value })}
                className={inputClass}
              />
            </Field>
            {num("ph", "pH")}
            {num("organic_carbon_pct", t("soilTests.oc"))}
            {num("nitrogen_pct", t("soilTests.n"), "0.01")}
            {num("phosphorus_ppm", t("soilTests.p"))}
            {num("potassium_ppm", t("soilTests.k"))}
            <Field id="soil-texture" label={t("soilTests.texture")}>
              <Input
                id="soil-texture"
                value={f.texture}
                onChange={(e) => setF({ ...f, texture: e.target.value })}
                className={inputClass}
                placeholder="clay loam"
              />
            </Field>
            <Field id="soil-lab" label={t("soilTests.lab")}>
              <Input
                id="soil-lab"
                value={f.lab}
                onChange={(e) => setF({ ...f, lab: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
          {add.isError ? <InlineError error={add.error} /> : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="submit" size="xl" disabled={add.isPending}>
              <Plus aria-hidden="true" />
              {t("soilTests.add")}
            </Button>
            <Button type="button" size="xl" variant="outline" onClick={() => setAdding(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          size="xl"
          variant="outline"
          className="mt-4 w-full"
          onClick={() => setAdding(true)}
        >
          <Plus aria-hidden="true" />
          {t("soilTests.add")}
        </Button>
      )}
    </section>
  );
}

function SoilMapCard({ farm }: { farm: Farm }) {
  const { t } = useLanguage();
  const soil = useQuery({
    queryKey: ["soil", farm.id],
    queryFn: () => api.soil(farm.latitude, farm.longitude),
    staleTime: 3_600_000,
  });
  const top = soil.data?.properties?.topsoil_0_30cm;
  const cond = soil.data?.conditions;
  const item = (label: string, value: string) => (
    <div className="rounded-xl bg-muted p-3">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Layers className="size-6 text-primary" aria-hidden="true" />
        {t("soilMap.title")}
      </h2>
      <p className="mt-1 text-base text-muted-foreground">{t("soilMap.intro")}</p>
      {soil.isPending ? <Loading /> : null}
      {soil.isError ? <InlineError error={soil.error} onRetry={() => void soil.refetch()} /> : null}
      {top && soil.data?.properties?.available ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {item("pH", String(top["ph"] ?? "–"))}
          {item(t("soilMap.texture"), String(top["texture"] ?? "–"))}
          {item(t("soilMap.carbon"), `${top["organic_carbon_g_kg"] ?? "–"} g/kg`)}
          {item(t("soilMap.nitrogen"), `${top["nitrogen_g_kg"] ?? "–"} g/kg`)}
        </div>
      ) : soil.data?.properties?.note ? (
        <p className="mt-3 text-base">{soil.data.properties.note}</p>
      ) : null}
      {cond ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {item(t("soilMap.moistureTop"), String(cond.soil_moisture_m3_m3["3-9cm"] ?? "–"))}
          {item(t("soilMap.moistureRoot"), String(cond.soil_moisture_m3_m3["9-27cm"] ?? "–"))}
          {item(t("soilMap.balance"), `${cond.next_7_days.water_balance_mm ?? "–"} mm`)}
        </div>
      ) : null}
      {soil.data?.properties ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {soil.data.properties.source.attribution}
        </p>
      ) : null}
    </section>
  );
}
