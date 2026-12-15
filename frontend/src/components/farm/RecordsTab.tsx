import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Copy,
  Cpu,
  Download,
  FileText,
  ImagePlus,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { AuthImage } from "@/components/AuthImage";
import { Field, inputClass } from "@/components/Field";
import { Empty, InlineError, Loading } from "@/components/QueryState";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/i18n/LanguageContext";
import { getApiBaseUrl } from "@/lib/apiBase";
import { api, type DeviceCreated, type Farm, type FarmFile } from "@/lib/backend";
import { formatDate, formatDateTime, numOrNull, round, strOrNull, todayIso } from "@/lib/format";
import { compressImage } from "@/lib/image";

export function RecordsTab({ farm }: { farm: Farm }) {
  return (
    <div className="space-y-4">
      <ReadingsCard farm={farm} />
      <FilesCard farm={farm} />
      <SensorsCard farm={farm} />
    </div>
  );
}

function ReadingsCard({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const summary = useQuery({
    queryKey: ["readings-summary", farm.id],
    queryFn: () => api.readingsSummary(farm.id),
  });
  const list = useQuery({
    queryKey: ["readings", farm.id],
    queryFn: () => api.readings(farm.id, { limit: 20 }),
  });
  const metrics = useQuery({
    queryKey: ["metrics", farm.id],
    queryFn: () => api.metrics(farm.id),
    staleTime: Infinity,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["readings", farm.id] });
    void qc.invalidateQueries({ queryKey: ["readings-summary", farm.id] });
  };
  const [metric, setMetric] = useState("soil_moisture");
  const [value, setValue] = useState("");
  const [when, setWhen] = useState("");
  const add = useMutation({
    mutationFn: () => {
      const unit = metrics.data?.metrics.find((m) => m.metric === metric)?.unit ?? null;
      return api.addReadings(farm.id, [
        {
          metric,
          value: Number(value),
          unit,
          recorded_at: when ? new Date(when).toISOString() : null,
        },
      ]);
    },
    onSuccess: () => {
      setValue("");
      setWhen("");
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteReading(farm.id, id),
    onSuccess: refresh,
  });
  const csvInput = useRef<HTMLInputElement>(null);
  const importCsv = useMutation({
    mutationFn: (file: File) => api.importReadingsCsv(farm.id, file),
    onSuccess: refresh,
  });

  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Activity className="size-6 text-primary" aria-hidden="true" />
        {t("readings.title")}
      </h2>
      <p className="mt-1 text-base text-muted-foreground">{t("readings.intro")}</p>

      {summary.data && summary.data.metrics.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {summary.data.metrics.map((m) => (
            <div key={m.metric} className="rounded-xl bg-sky-soft p-3">
              <p className="text-sm text-muted-foreground">{m.metric.replaceAll("_", " ")}</p>
              <p className="text-xl font-semibold">
                {round(m.latest_value, 1)} {m.unit}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("readings.range", {
                  min: round(m.min),
                  max: round(m.max),
                  avg: round(m.avg),
                  n: m.count,
                })}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      <form
        className="mt-4 grid gap-3 rounded-xl bg-muted p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Field id="reading-metric" label={t("readings.metric")}>
          <Input
            id="reading-metric"
            list="metric-options"
            required
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
            className={inputClass}
          />
        </Field>
        <datalist id="metric-options">
          {metrics.data?.metrics.map((m) => (
            <option key={m.metric} value={m.metric}>
              {m.unit}
            </option>
          ))}
        </datalist>
        <Field id="reading-value" label={t("readings.value")}>
          <Input
            id="reading-value"
            type="number"
            step="any"
            required
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field id="reading-when" label={t("readings.when")}>
          <Input
            id="reading-when"
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Button type="submit" size="xl" disabled={add.isPending}>
          <Plus aria-hidden="true" />
          {t("readings.add")}
        </Button>
      </form>
      {add.isError ? (
        <div className="mt-2">
          <InlineError error={add.error} />
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          ref={csvInput}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) importCsv.mutate(file);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => csvInput.current?.click()}
          disabled={importCsv.isPending}
        >
          <Upload aria-hidden="true" />
          {t("readings.importCsv")}
        </Button>
        <span className="text-sm text-muted-foreground">{t("readings.csvHint")}</span>
      </div>
      {importCsv.isSuccess ? (
        <p className="mt-2 text-base font-semibold text-primary">
          {t("readings.imported", { n: importCsv.data.created })}
        </p>
      ) : null}
      {importCsv.isError ? (
        <div className="mt-2">
          <InlineError error={importCsv.error} />
        </div>
      ) : null}

      <div className="mt-4 space-y-2">
        {list.isPending ? <Loading /> : null}
        {list.isError ? (
          <InlineError error={list.error} onRetry={() => void list.refetch()} />
        ) : null}
        {list.data?.length === 0 ? <Empty>{t("readings.none")}</Empty> : null}
        {list.data && list.data.length > 0 ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {list.data.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-base">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{r.metric.replaceAll("_", " ")}</span>: {r.value}{" "}
                  {r.unit}
                  <span className="block text-sm text-muted-foreground">
                    {formatDateTime(r.recorded_at, language)} · {t(`source.${r.source}`)}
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
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

function FilesCard({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const files = useQuery({ queryKey: ["files", farm.id], queryFn: () => api.files(farm.id) });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["files", farm.id] });
  const input = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState("");
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const isImage = file.type.startsWith("image/");
      const body = isImage ? await compressImage(file) : file;
      const name = isImage ? file.name.replace(/\.\w+$/, "") + ".jpg" : file.name;
      return api.uploadFile(farm.id, body, name, strOrNull(caption) ?? undefined, todayIso());
    },
    onSuccess: () => {
      setCaption("");
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteFile(farm.id, id),
    onSuccess: refresh,
  });

  async function download(file: FarmFile) {
    const blob = await api.fileContent(farm.id, file.id);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <ImagePlus className="size-6 text-primary" aria-hidden="true" />
        {t("files.title")}
      </h2>
      <p className="mt-1 text-base text-muted-foreground">{t("files.intro")}</p>
      <div className="mt-3 space-y-2 rounded-xl bg-muted p-3">
        <Field id="file-caption" label={t("files.caption")} hint={t("files.captionHint")}>
          <Input
            id="file-caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            className={inputClass}
            placeholder={t("files.captionPlaceholder")}
          />
        </Field>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf,text/csv"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload.mutate(file);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          size="xl"
          className="w-full"
          disabled={upload.isPending}
          onClick={() => input.current?.click()}
        >
          <Upload aria-hidden="true" />
          {upload.isPending ? t("files.uploading") : t("files.upload")}
        </Button>
        {upload.isError ? <InlineError error={upload.error} /> : null}
      </div>
      <div className="mt-3">
        {files.isPending ? <Loading /> : null}
        {files.isError ? (
          <InlineError error={files.error} onRetry={() => void files.refetch()} />
        ) : null}
        {files.data?.length === 0 ? <Empty>{t("files.none")}</Empty> : null}
        <ul className="grid gap-3 sm:grid-cols-2">
          {files.data?.map((f) => (
            <li key={f.id} className="overflow-hidden rounded-xl border border-border">
              {f.kind === "photo" ? (
                <AuthImage
                  load={() => api.fileContent(farm.id, f.id)}
                  alt={f.caption ?? f.filename}
                  className="aspect-[4/3] w-full object-cover"
                  deps={[f.id]}
                />
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center bg-muted">
                  <FileText className="size-12 text-muted-foreground" aria-hidden="true" />
                </div>
              )}
              <div className="flex items-start gap-2 p-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">
                    {f.caption ?? f.filename}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {formatDate(f.taken_on ?? f.created_at, language)} ·{" "}
                    {Math.max(1, Math.round(f.size_bytes / 1024))} KB
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("files.download")}
                  onClick={() => void download(f)}
                >
                  <Download aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("common.delete")}
                  onClick={() => remove.mutate(f.id)}
                >
                  <Trash2 className="text-status-problem" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function SensorsCard({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const devices = useQuery({ queryKey: ["devices", farm.id], queryFn: () => api.devices(farm.id) });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["devices", farm.id] });
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [created, setCreated] = useState<DeviceCreated | null>(null);
  const register = useMutation({
    mutationFn: () => api.registerDevice(farm.id, { name, device_type: strOrNull(type) }),
    onSuccess: (dev) => {
      setCreated(dev);
      setName("");
      setType("");
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteDevice(farm.id, id),
    onSuccess: refresh,
  });
  const example = created
    ? `curl -X POST ${getApiBaseUrl() ?? ""}/api/ingest/readings \\\n  -H "X-Device-Key: ${created.api_key}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"readings":[{"metric":"soil_moisture","value":21.5}]}'`
    : "";

  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Cpu className="size-6 text-primary" aria-hidden="true" />
        {t("sensors.title")}
      </h2>
      <p className="mt-1 text-base text-muted-foreground">{t("sensors.intro")}</p>

      {created ? (
        <div className="mt-3 space-y-2 rounded-xl border-2 border-gold bg-gold-soft p-3">
          <p className="text-base font-semibold">{t("sensors.keyOnce")}</p>
          <code className="block rounded-lg bg-card p-2 text-sm break-all">{created.api_key}</code>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void navigator.clipboard.writeText(created.api_key)}
          >
            <Copy aria-hidden="true" />
            {t("common.copy")}
          </Button>
          <p className="text-sm">{t("sensors.howTo")}</p>
          <pre className="overflow-x-auto rounded-lg bg-card p-2 text-xs">{example}</pre>
          <Button type="button" size="sm" variant="ghost" onClick={() => setCreated(null)}>
            {t("sensors.saved")}
          </Button>
        </div>
      ) : null}

      <form
        className="mt-3 grid gap-3 rounded-xl bg-muted p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          register.mutate();
        }}
      >
        <Field id="sensor-name" label={t("sensors.name")}>
          <Input
            id="sensor-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
            placeholder={t("sensors.namePlaceholder")}
          />
        </Field>
        <Field id="sensor-type" label={t("sensors.type")}>
          <Input
            id="sensor-type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className={inputClass}
            placeholder={t("sensors.typePlaceholder")}
          />
        </Field>
        <Button type="submit" size="xl" disabled={register.isPending}>
          <Plus aria-hidden="true" />
          {t("sensors.register")}
        </Button>
      </form>
      {register.isError ? (
        <div className="mt-2">
          <InlineError error={register.error} />
        </div>
      ) : null}

      <div className="mt-3 space-y-2">
        {devices.isPending ? <Loading /> : null}
        {devices.isError ? (
          <InlineError error={devices.error} onRetry={() => void devices.refetch()} />
        ) : null}
        {devices.data?.length === 0 ? <Empty>{t("sensors.none")}</Empty> : null}
        {devices.data?.map((d) => (
          <article
            key={d.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-semibold">{d.name}</span>
              <span className="block text-sm text-muted-foreground">
                {d.device_type ? `${d.device_type} · ` : ""}
                {d.key_prefix}… ·{" "}
                {d.last_seen_at
                  ? t("sensors.lastSeen", { time: formatDateTime(d.last_seen_at, language) })
                  : t("sensors.neverSeen")}
              </span>
            </span>
            <StatusPill tone={d.last_seen_at ? "healthy" : "neutral"}>
              {d.last_seen_at ? t("sensors.active") : t("sensors.waiting")}
            </StatusPill>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("common.delete")}
              onClick={() => remove.mutate(d.id)}
            >
              <Trash2 className="text-status-problem" aria-hidden="true" />
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}
