import { Link, useLocation } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import type { ReactNode } from "react";

import { Loading } from "@/components/QueryState";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAuth } from "@/lib/auth";

/** Shows its children only to a signed-in farmer; otherwise a sign-in prompt. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  if (!ready)
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Loading />
      </div>
    );
  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <section className="card-soft p-6 text-center">
          <LogIn className="mx-auto size-12 text-primary" aria-hidden="true" />
          <h1 className="mt-3 text-3xl font-bold">{t("auth.requiredTitle")}</h1>
          <p className="mt-2 text-lg text-muted-foreground">{t("auth.requiredText")}</p>
          <Button asChild size="xl" className="mt-6 w-full sm:w-auto">
            <Link to="/login" search={{ redirect: location.href }}>
              <LogIn aria-hidden="true" />
              {t("auth.signIn")}
            </Link>
          </Button>
        </section>
      </div>
    );
  }
  return <>{children}</>;
}
