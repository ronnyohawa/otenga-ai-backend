import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2, LogIn, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Field, inputClass } from "@/components/Field";
import { InlineError } from "@/components/QueryState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAuth } from "@/lib/auth";
import { strOrNull } from "@/lib/format";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search["redirect"] === "string" ? { redirect: search["redirect"] } : {},
  head: () => ({ meta: [{ title: "Sign in — Otenga AI" }] }),
  component: LoginPage,
});

function LoginPage() {
  const { t } = useLanguage();
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const { redirect } = Route.useSearch();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await login(email, password);
      else await register({ email, password, full_name: name, phone_number: strOrNull(phone) });
      if (redirect && redirect.startsWith("/") && !redirect.startsWith("//"))
        window.location.assign(redirect);
      else await navigate({ to: "/farms" });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8 sm:py-12">
      <h1 className="text-4xl font-bold sm:text-5xl">
        {mode === "login" ? t("auth.signInTitle") : t("auth.registerTitle")}
      </h1>
      <p className="mt-2 text-lg text-muted-foreground">{t("auth.intro")}</p>

      <div role="tablist" className="mt-6 grid grid-cols-2 gap-2 rounded-2xl bg-muted p-1">
        {(["login", "register"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className={`min-h-12 rounded-xl text-base font-semibold ${mode === m ? "bg-card shadow-soft" : "text-muted-foreground"}`}
          >
            {m === "login" ? t("auth.signIn") : t("auth.register")}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="card-soft mt-4 space-y-4 p-4 sm:p-6">
        {mode === "register" ? (
          <Field id="name" label={t("auth.name")}>
            <Input
              id="name"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </Field>
        ) : null}
        <Field id="email" label={t("auth.email")}>
          <Input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field
          id="password"
          label={t("auth.password")}
          {...(mode === "register" ? { hint: t("auth.passwordHint") } : {})}
        >
          <Input
            id="password"
            type="password"
            required
            minLength={mode === "register" ? 8 : 1}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </Field>
        {mode === "register" ? (
          <Field id="phone" label={t("auth.phone")} hint={t("auth.phoneHint")}>
            <Input
              id="phone"
              type="tel"
              autoComplete="tel"
              placeholder="0712 345 678"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputClass}
            />
          </Field>
        ) : null}
        {error ? <InlineError error={error} /> : null}
        <Button type="submit" size="xl" className="w-full" disabled={busy}>
          {busy ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : mode === "login" ? (
            <LogIn aria-hidden="true" />
          ) : (
            <UserPlus aria-hidden="true" />
          )}
          {mode === "login" ? t("auth.signIn") : t("auth.register")}
        </Button>
      </form>
    </div>
  );
}
