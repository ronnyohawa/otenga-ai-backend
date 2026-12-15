import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bug,
  CalendarClock,
  CloudSun,
  Loader2,
  MessageSquareText,
  Send,
  ShieldAlert,
  Sprout,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import { Field, inputClass } from "@/components/Field";
import { InlineError, Loading } from "@/components/QueryState";
import { RequireAuth } from "@/components/RequireAuth";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/i18n/LanguageContext";
import { api, type Analysis, type AnalysisImage } from "@/lib/backend";
import { formatDateTime, strOrNull } from "@/lib/format";
import { RISK_TONE, SMS_TONE, STATUS_TONE } from "@/lib/tones";

export const Route = createFileRoute("/analysis/$farmId/$analysisId")({
  head: () => ({ meta: [{ title: "Farm report — Otenga AI" }] }),
  component: () => (
    <RequireAuth>
      <AnalysisPage />
    </RequireAuth>
  ),
});

const TOPICS = [
  "weather",
  "water",
  "soil",
  "crop_health",
  "pests_diseases",
  "climate_outlook",
  "crop_planning",
  "air_quality",
  "other",
] as const;

function AnalysisPage() {
  const { t, language } = useLanguage();
  const topicLabel = (topic: string) =>
    (TOPICS as readonly string[]).includes(topic)
      ? t(`topic.${topic as (typeof TOPICS)[number]}`)
      : topic;
  const { farmId, analysisId } = Route.useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ["analysis", farmId, analysisId],
    queryFn: () => api.analysis(farmId, analysisId, true),
    refetchInterval: (query) =>
      ["pending", "running"].includes(query.state.data?.status ?? "") ? 4000 : false,
  });
  const remove = useMutation({
    mutationFn: () => api.deleteAnalysis(farmId, analysisId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["analyses", farmId] });
      await navigate({ to: "/farms/$farmId", params: { farmId }, search: { tab: "analysis" } });
    },
  });

  const back = (
    <Link
      to="/farms/$farmId"
      params={{ farmId }}
      search={{ tab: "analysis" }}
      className="inline-flex items-center gap-1 text-base font-medium text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {t("analysis.backToFarm")}
    </Link>
  );
  if (q.isPending)
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        {back}
        <Loading />
      </div>
    );
  if (q.isError)
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        {back}
        <InlineError error={q.error} onRetry={() => void q.refetch()} />
      </div>
    );
  const a = q.data;
  const r = a.report;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:py-10">
      {back}
      {a.status !== "completed" || !r ? (
        <section className="card-soft p-6">
          <StatusPill tone={a.status === "failed" ? "problem" : "neutral"}>
            {t(`analysisStatus.${a.status}`)}
          </StatusPill>
          {a.error ? (
            <p className="mt-3 text-lg">{a.error}</p>
          ) : (
            <Loading label={t("analysis.running")} />
          )}
        </section>
      ) : (
        <>
          <section className="card-soft p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={STATUS_TONE[r.overall_status] ?? "neutral"}>
                {t(`reportStatus.${r.overall_status}`)}
              </StatusPill>
              <span className="text-sm text-muted-foreground">
                {formatDateTime(a.completed_at ?? a.created_at, language)} · {a.model}
              </span>
            </div>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{r.headline}</h1>
            <p className="mt-3 text-lg leading-relaxed">{r.summary}</p>
          </section>

          {r.answer ? (
            <section className="rounded-[1.25rem] border-2 border-gold bg-gold-soft p-4 shadow-soft sm:p-6">
              <h2 className="text-xl font-semibold">
                {a.question ? t("analysis.yourQuestion") : t("analysis.answer")}
              </h2>
              {a.question ? (
                <p className="mt-1 text-base text-muted-foreground italic">“{a.question}”</p>
              ) : null}
              <p className="mt-3 text-lg leading-relaxed whitespace-pre-line">{r.answer}</p>
            </section>
          ) : null}

          <SmsCard analysis={a} />

          {r.actions.length > 0 ? (
            <section className="card-soft p-4 sm:p-6">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <CalendarClock className="size-6 text-primary" aria-hidden="true" />
                {t("analysis.actions")}
              </h2>
              <ol className="mt-3 space-y-3">
                {r.actions.map((act, i) => (
                  <li key={i} className="rounded-xl border border-border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill tone={RISK_TONE[act.priority] ?? "neutral"}>
                        {t(`priority.${act.priority}`)}
                      </StatusPill>
                      <span className="text-base font-semibold">{act.when}</span>
                    </div>
                    <p className="mt-2 text-lg">{act.action}</p>
                    <p className="mt-1 text-base text-muted-foreground">{act.why}</p>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {r.disease_alerts && r.disease_alerts.length > 0 ? (
            <section className="card-soft p-4 sm:p-6">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <Bug className="size-6 text-primary" aria-hidden="true" />
                {t("analysis.diseaseAlerts")}
              </h2>
              <ul className="mt-3 space-y-2">
                {r.disease_alerts.map((d, i) => (
                  <li key={i} className="rounded-xl border border-border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill tone={RISK_TONE[d.risk] ?? "neutral"}>
                        {t(`level.${d.risk}`)}
                      </StatusPill>
                      <span className="text-lg font-semibold">{d.name}</span>
                      <span className="text-sm text-muted-foreground">
                        {d.crop} · {d.when}
                      </span>
                    </div>
                    <p className="mt-1 text-base">{d.advice}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {r.outlook ? (
            <section className="card-soft p-4 sm:p-6">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <CloudSun className="size-6 text-primary" aria-hidden="true" />
                {t("analysis.outlook")}
              </h2>
              <p className="mt-3 text-lg leading-relaxed">{r.outlook}</p>
            </section>
          ) : null}

          {r.crop_recommendations && r.crop_recommendations.length > 0 ? (
            <section className="card-soft p-4 sm:p-6">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <Sprout className="size-6 text-primary" aria-hidden="true" />
                {t("analysis.nextSeason")}
              </h2>
              <ul className="mt-3 space-y-2">
                {r.crop_recommendations.map((c, i) => (
                  <li key={i} className="rounded-xl border border-border p-3">
                    <span className="text-lg font-semibold capitalize">{c.crop}</span>{" "}
                    <span className="text-sm text-muted-foreground">
                      · {c.suitability} · {c.when_to_plant}
                    </span>
                    <p className="mt-1 text-base">{c.why}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {r.sections.map((s, i) => (
            <section key={i} className="card-soft p-4 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill tone={STATUS_TONE[s.status] ?? "neutral"}>
                  {t(`reportStatus.${s.status}`)}
                </StatusPill>
                <span className="text-sm text-muted-foreground">{topicLabel(s.topic)}</span>
              </div>
              <h2 className="mt-2 text-xl font-semibold">{s.title}</h2>
              <p className="mt-2 text-lg leading-relaxed">{s.findings}</p>
              <ImageRow images={a.images.filter((img) => s.image_refs.includes(img.index))} />
            </section>
          ))}

          {r.risks.length > 0 ? (
            <section className="card-soft p-4 sm:p-6">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <ShieldAlert className="size-6 text-primary" aria-hidden="true" />
                {t("analysis.risks")}
              </h2>
              <ul className="mt-3 space-y-2">
                {r.risks.map((risk, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2 text-base">
                    <StatusPill tone={RISK_TONE[risk.likelihood] ?? "neutral"}>
                      {t(`level.${risk.likelihood}`)}
                    </StatusPill>
                    <span className="font-semibold">{risk.risk}</span>
                    <span className="text-muted-foreground">· {risk.timeframe}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="card-soft p-4 sm:p-6">
            <h2 className="text-xl font-semibold">{t("analysis.images")}</h2>
            <ImageRow images={a.images} large />
          </section>

          {[...r.data_gaps, ...a.data_gaps].length > 0 ? (
            <section className="card-soft p-4 sm:p-6">
              <h2 className="text-xl font-semibold">{t("analysis.gaps")}</h2>
              <ul className="mt-2 list-disc space-y-1 pl-6 text-base text-muted-foreground">
                {[...r.data_gaps, ...a.data_gaps].map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      {remove.isError ? <InlineError error={remove.error} /> : null}
      {a.status !== "pending" && a.status !== "running" ? (
        <Button
          type="button"
          variant="ghost"
          className="text-status-problem"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          <Trash2 aria-hidden="true" />
          {t("analysis.delete")}
        </Button>
      ) : null}
    </div>
  );
}

function ImageRow({ images, large = false }: { images: AnalysisImage[]; large?: boolean }) {
  if (images.length === 0) return null;
  return (
    <div className={`mt-3 grid gap-3 ${large ? "sm:grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
      {images.map((img) => (
        <figure key={img.index} className="overflow-hidden rounded-xl border border-border bg-card">
          {img.data_url ? (
            <img src={img.data_url} alt={img.title} className="aspect-square w-full object-cover" />
          ) : null}
          <figcaption className="p-2 text-sm">
            <span className="font-semibold">
              {img.index}. {img.title}
            </span>
            {large ? <span className="block text-muted-foreground">{img.caption}</span> : null}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function SmsCard({ analysis }: { analysis: Analysis }) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState("");
  const send = useMutation({
    mutationFn: () => api.sendAnalysisSms(analysis.farm_id, analysis.id, strOrNull(phone)),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["analysis", analysis.farm_id, analysis.id] });
      void queryClient.invalidateQueries({ queryKey: ["sms-messages"] });
    },
  });
  const sms = analysis.sms;
  return (
    <section className="card-soft overflow-hidden">
      <h2 className="flex items-center gap-2 px-4 pt-4 text-xl font-semibold sm:px-6 sm:pt-6">
        <MessageSquareText className="size-6 text-primary" aria-hidden="true" />
        {t("sms.title")}
      </h2>
      {analysis.report?.sms_text ? (
        <div className="mt-3 bg-chat-bg px-4 py-4 sm:px-6">
          <p className="ml-auto max-w-[32rem] rounded-2xl rounded-tr-sm bg-chat-out px-4 py-3 text-lg leading-relaxed whitespace-pre-line shadow-soft">
            {analysis.report.sms_text}
          </p>
        </div>
      ) : null}
      <div className="space-y-3 p-4 sm:p-6">
        {sms ? (
          <p className="flex flex-wrap items-center gap-2 text-base">
            <StatusPill tone={SMS_TONE[sms.status] ?? "neutral"}>
              {t(`sms.status.${sms.status as "sent"}`)}
            </StatusPill>
            {t("sms.sentTo", { to: sms.to, time: formatDateTime(sms.sent_at, language) })}
            {sms.error ? <span className="text-status-problem">{sms.error}</span> : null}
          </p>
        ) : (
          <p className="text-base text-muted-foreground">{t("sms.notSent")}</p>
        )}
        <Field id="sms-phone" label={t("sms.otherNumber")} hint={t("sms.otherNumberHint")}>
          <Input
            id="sms-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0712 345 678"
            className={inputClass}
          />
        </Field>
        {send.isError ? <InlineError error={send.error} /> : null}
        {send.isSuccess ? (
          <p className="text-base font-semibold text-primary">
            {t("sms.sentOk", { to: send.data.to })}
          </p>
        ) : null}
        <Button
          type="button"
          size="xl"
          variant="whatsapp"
          className="w-full"
          disabled={send.isPending}
          onClick={() => send.mutate()}
        >
          {send.isPending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <Send aria-hidden="true" />
          )}
          {sms ? t("sms.resend") : t("sms.send")}
        </Button>
      </div>
    </section>
  );
}
