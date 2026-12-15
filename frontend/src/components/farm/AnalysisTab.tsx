import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Loader2, Sparkles } from "lucide-react";
import { useState } from "react";

import { EagleLoader } from "@/components/EagleLoader";
import { Field } from "@/components/Field";
import { Empty, InlineError, Loading } from "@/components/QueryState";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/i18n/LanguageContext";
import { api, waitForAnalysis, type Farm } from "@/lib/backend";
import { formatDateTime } from "@/lib/format";
import { STATUS_TONE } from "@/lib/tones";

const LANGUAGE_NAMES = { sw: "Kiswahili", luo: "Dholuo", en: "English" } as const;

export function AnalysisTab({ farm }: { farm: Farm }) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [question, setQuestion] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const ai = useQuery({ queryKey: ["ai-status"], queryFn: api.aiStatus });
  const list = useQuery({ queryKey: ["analyses", farm.id], queryFn: () => api.analyses(farm.id) });

  const run = useMutation({
    mutationFn: async () => {
      const lang = language === "en" ? "" : ` Answer in ${LANGUAGE_NAMES[language]}.`;
      const q = question.trim() ? question.trim() + lang : lang.trim() || null;
      const started = await api.startAnalysis(farm.id, q);
      setStatus(started.status);
      const done = await waitForAnalysis(farm.id, started.id, { onStatus: setStatus });
      return done;
    },
    onSettled: () => {
      setStatus(null);
      void queryClient.invalidateQueries({ queryKey: ["analyses", farm.id] });
      void queryClient.invalidateQueries({ queryKey: ["sms-messages"] });
    },
    onSuccess: (done) => {
      void navigate({
        to: "/analysis/$farmId/$analysisId",
        params: { farmId: farm.id, analysisId: done.id },
      });
    },
  });

  if (run.isPending)
    return (
      <EagleLoader text={status === "running" ? t("analysis.running") : t("analysis.starting")} />
    );

  return (
    <div className="space-y-4">
      <section className="card-soft space-y-4 p-4 sm:p-6">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Sparkles className="size-6 text-primary" aria-hidden="true" />
          {t("analysis.title")}
        </h2>
        <p className="text-base text-muted-foreground">{t("analysis.intro")}</p>
        <Field id="question" label={t("analysis.question")} hint={t("analysis.questionHint")}>
          <Textarea
            id="question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={900}
            className="min-h-24 rounded-xl text-base"
            placeholder={t("analysis.questionPlaceholder")}
          />
        </Field>
        {ai.data && !ai.data.ready ? (
          <InlineError error={new Error(ai.data.detail ?? t("analysis.aiNotReady"))} />
        ) : null}
        {run.isError ? <InlineError error={run.error} /> : null}
        <Button
          type="button"
          size="xl"
          className="w-full"
          disabled={run.isPending || ai.data?.ready === false}
          onClick={() => run.mutate()}
        >
          {run.isPending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles aria-hidden="true" />
          )}
          {t("analysis.start")}
        </Button>
        <p className="text-sm text-muted-foreground">{t("analysis.smsNote")}</p>
      </section>

      <section className="card-soft p-4 sm:p-6">
        <h2 className="text-xl font-semibold">{t("analysis.past")}</h2>
        <div className="mt-3 space-y-2">
          {list.isPending ? <Loading /> : null}
          {list.isError ? (
            <InlineError error={list.error} onRetry={() => void list.refetch()} />
          ) : null}
          {list.data?.length === 0 ? <Empty>{t("analysis.none")}</Empty> : null}
          {list.data?.map((a) => (
            <Link
              key={a.id}
              to="/analysis/$farmId/$analysisId"
              params={{ farmId: farm.id, analysisId: a.id }}
              className="flex items-center gap-3 rounded-xl border border-border p-3 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
            >
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  {a.overall_status ? (
                    <StatusPill tone={STATUS_TONE[a.overall_status] ?? "neutral"}>
                      {t(`reportStatus.${a.overall_status}`)}
                    </StatusPill>
                  ) : (
                    <StatusPill tone={a.status === "failed" ? "problem" : "neutral"}>
                      {t(`analysisStatus.${a.status}`)}
                    </StatusPill>
                  )}
                  <span className="text-sm text-muted-foreground">
                    {formatDateTime(a.created_at, language)}
                  </span>
                </span>
                <span className="mt-1 block text-base font-semibold">
                  {a.headline ?? a.error ?? a.question ?? t("analysis.untitled")}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
