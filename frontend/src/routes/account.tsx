import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Bell, CheckCircle2, LogOut, MessageSquareText, Save, Server } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { Field, inputClass } from "@/components/Field";
import { Empty, InlineError, Loading } from "@/components/QueryState";
import { RequireAuth } from "@/components/RequireAuth";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/backend";
import { formatDateTime, strOrNull } from "@/lib/format";
import { SMS_TONE } from "@/lib/tones";

export const Route = createFileRoute("/account")({
  head: () => ({ meta: [{ title: "My account — Otenga AI" }] }),
  component: () => (
    <RequireAuth>
      <AccountPage />
    </RequireAuth>
  ),
});

function AccountPage() {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-8 sm:py-12">
      <h1 className="text-4xl font-bold sm:text-5xl">{t("account.title")}</h1>
      <p className="text-lg text-muted-foreground">{user?.email}</p>
      <ProfileCard />
      <SystemStatus />
      <AlertsFeed />
      <SmsHistory />
      <Button
        type="button"
        size="xl"
        variant="outline"
        className="w-full"
        onClick={() => {
          logout();
          void navigate({ to: "/" });
        }}
      >
        <LogOut aria-hidden="true" />
        {t("auth.signOut")}
      </Button>
    </div>
  );
}

function ProfileCard() {
  const { t } = useLanguage();
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.full_name ?? "");
  const [phone, setPhone] = useState(user?.phone_number ?? "");
  const [smsOn, setSmsOn] = useState(user?.sms_enabled ?? true);
  const [alertsOn, setAlertsOn] = useState(user?.sms_alerts_enabled ?? true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.full_name);
    setPhone(user.phone_number ?? "");
    setSmsOn(user.sms_enabled);
    setAlertsOn(user.sms_alerts_enabled);
  }, [user]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      setUser(
        await api.updateMe({
          full_name: name,
          phone_number: strOrNull(phone),
          sms_enabled: smsOn,
          sms_alerts_enabled: alertsOn,
        }),
      );
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="card-soft space-y-4 p-4 sm:p-6">
      <h2 className="text-xl font-semibold">{t("account.profile")}</h2>
      <Field id="acc-name" label={t("auth.name")}>
        <Input
          id="acc-name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field id="acc-phone" label={t("auth.phone")} hint={t("auth.phoneHint")}>
        <Input
          id="acc-phone"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className={inputClass}
          placeholder="0712 345 678"
        />
      </Field>
      <label className="flex items-center justify-between gap-4 rounded-xl border border-border p-3">
        <span>
          <span className="block text-base font-semibold">{t("account.smsAnalysis")}</span>
          <span className="block text-sm text-muted-foreground">
            {t("account.smsAnalysisHint")}
          </span>
        </span>
        <Switch checked={smsOn} onCheckedChange={setSmsOn} />
      </label>
      <label className="flex items-center justify-between gap-4 rounded-xl border border-border p-3">
        <span>
          <span className="block text-base font-semibold">{t("account.smsAlerts")}</span>
          <span className="block text-sm text-muted-foreground">{t("account.smsAlertsHint")}</span>
        </span>
        <Switch checked={alertsOn} onCheckedChange={setAlertsOn} />
      </label>
      {error ? <InlineError error={error} /> : null}
      {saved ? (
        <p className="flex items-center gap-2 text-base font-semibold text-primary" role="status">
          <CheckCircle2 className="size-5" aria-hidden="true" />
          {t("common.saved")}
        </p>
      ) : null}
      <Button type="submit" size="xl" className="w-full" disabled={busy}>
        <Save aria-hidden="true" />
        {t("common.save")}
      </Button>
    </form>
  );
}

function SystemStatus() {
  const { t } = useLanguage();
  const health = useQuery({ queryKey: ["health"], queryFn: api.health });
  const ai = useQuery({ queryKey: ["ai-status"], queryFn: api.aiStatus });
  const sms = useQuery({ queryKey: ["sms-status"], queryFn: api.smsStatus });
  const pill = (ok: boolean | undefined, label: string, detail?: string | null) => (
    <StatusPill tone={ok === undefined ? "neutral" : ok ? "healthy" : "problem"}>
      {label}
      {detail ? `: ${detail}` : ""}
    </StatusPill>
  );
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Server className="size-6 text-primary" aria-hidden="true" />
        {t("account.system")}
      </h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {pill(
          health.data ? health.data.status === "ok" : health.isError ? false : undefined,
          t("account.server"),
        )}
        {pill(
          ai.data?.ready,
          t("account.ai"),
          ai.data ? (ai.data.ready ? ai.data.model : ai.data.detail) : null,
        )}
        {pill(
          sms.data?.ready,
          t("account.sms"),
          sms.data ? (sms.data.ready ? sms.data.environment : sms.data.detail) : null,
        )}
      </div>
    </section>
  );
}

function AlertsFeed() {
  const { t, language } = useLanguage();
  const alerts = useQuery({ queryKey: ["alerts"], queryFn: () => api.alerts(undefined, 20) });
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Bell className="size-6 text-primary" aria-hidden="true" />
        {t("alerts.title")}
      </h2>
      <div className="mt-3 space-y-2">
        {alerts.isPending ? <Loading /> : null}
        {alerts.isError ? (
          <InlineError error={alerts.error} onRetry={() => void alerts.refetch()} />
        ) : null}
        {alerts.data?.length === 0 ? <Empty>{t("alerts.none")}</Empty> : null}
        {alerts.data?.map((a) => (
          <article key={a.id} className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={a.severity === "high" ? "problem" : "watch"}>
                {t(`level.${a.severity}`)}
              </StatusPill>
              <span className="text-sm text-muted-foreground">
                {formatDateTime(a.created_at, language)}
              </span>
              {a.sms_status ? (
                <StatusPill tone={SMS_TONE[a.sms_status] ?? "neutral"}>
                  SMS: {a.sms_status}
                </StatusPill>
              ) : null}
            </div>
            <h3 className="mt-2 text-lg font-semibold">{a.title}</h3>
            <p className="text-base text-muted-foreground">{a.message}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function SmsHistory() {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const sms = useQuery({ queryKey: ["sms-messages"], queryFn: () => api.smsMessages(30) });
  return (
    <section className="card-soft p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <MessageSquareText className="size-6 text-primary" aria-hidden="true" />
          {t("sms.history")}
        </h2>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => void queryClient.invalidateQueries({ queryKey: ["sms-messages"] })}
        >
          {t("common.refresh")}
        </Button>
      </div>
      <div className="mt-3 space-y-2">
        {sms.isPending ? <Loading /> : null}
        {sms.isError ? <InlineError error={sms.error} onRetry={() => void sms.refetch()} /> : null}
        {sms.data?.length === 0 ? <Empty>{t("sms.none")}</Empty> : null}
        {sms.data?.map((m) => (
          <article key={m.id} className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <StatusPill tone={SMS_TONE[m.status] ?? "neutral"}>
                {t(`sms.status.${m.status}`)}
              </StatusPill>
              <span className="font-semibold">{m.to}</span>
              <span className="text-muted-foreground">
                {formatDateTime(m.created_at, language)}
              </span>
              {m.cost ? <span className="text-muted-foreground">{m.cost}</span> : null}
            </div>
            <p className="mt-2 text-base whitespace-pre-line">{m.body}</p>
            {m.error ? <p className="mt-1 text-sm text-status-problem">{m.error}</p> : null}
          </article>
        ))}
      </div>
    </section>
  );
}
