import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Camera,
  CloudDrizzle,
  CloudRain,
  CloudSun,
  LayoutGrid,
  ScanSearch,
  Sprout,
  Sun,
} from "lucide-react";

import { LogoMark } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import type { TranslationKey } from "@/i18n/translate";
import { FIELD_VIEW_URL } from "@/lib/links";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Otenga AI — An eagle's eye for every farm" },
      {
        name: "description",
        content:
          "Take a photo of a sick crop. Otenga AI finds the problem, checks the weather and tells Kenyan farmers what to do and when.",
      },
      { property: "og:title", content: "Otenga AI — An eagle's eye for every farm" },
      {
        property: "og:description",
        content:
          "Take a photo of a sick crop. Otenga AI finds the problem, checks the weather and tells Kenyan farmers what to do and when.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const STEPS: { icon: typeof Camera; titleKey: TranslationKey; textKey: TranslationKey }[] = [
  { icon: Camera, titleKey: "landing.step1Title", textKey: "landing.step1Text" },
  { icon: ScanSearch, titleKey: "landing.step2Title", textKey: "landing.step2Text" },
  { icon: CloudSun, titleKey: "landing.step3Title", textKey: "landing.step3Text" },
];

// TODO(team): replace these placeholder impact numbers with your own figures and sources.
const IMPACT: { value: string; labelKey: TranslationKey }[] = [
  { value: "40%", labelKey: "landing.impact1Label" }, // TODO(team): placeholder value
  { value: "2 min", labelKey: "landing.impact2Label" }, // TODO(team): placeholder value
  { value: "3", labelKey: "landing.impact3Label" }, // TODO(team): placeholder value
];

const SAMPLE_DAYS: { labelKey: TranslationKey; icon: typeof Sun; best: boolean }[] = [
  { labelKey: "day.today", icon: CloudDrizzle, best: false },
  { labelKey: "day.tomorrow", icon: CloudRain, best: false },
  { labelKey: "day.4", icon: CloudDrizzle, best: false },
  { labelKey: "day.5", icon: Sun, best: true },
];

function Index() {
  const { t } = useLanguage();

  return (
    <div>
      <section className="bg-[radial-gradient(48rem_26rem_at_85%_-10%,var(--gold-soft),transparent_65%)]">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-10 pb-14 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:pt-20 md:pb-24">
          <div>
            <LogoMark className="size-16 shadow-lift md:size-20" />
            <p className="mt-6 text-base font-bold tracking-[0.18em] text-primary uppercase">
              Otenga AI
            </p>
            <h1 className="mt-2 text-[2.5rem] leading-[1.05] font-bold text-balance sm:text-6xl">
              {t("common.tagline")}
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground sm:text-xl">
              {t("landing.heroText")}
            </p>
            <div className="mt-8 grid gap-3 sm:flex sm:flex-wrap">
              <Button asChild size="xl">
                <Link to="/diagnose">
                  <Camera aria-hidden="true" />
                  {t("landing.ctaDiagnose")}
                </Link>
              </Button>
              <Button asChild size="xl" variant="outline">
                <a href={FIELD_VIEW_URL} target="_blank" rel="noopener noreferrer">
                  <LayoutGrid aria-hidden="true" />
                  {t("landing.ctaDrone")}
                </a>
              </Button>
              <Button asChild size="xl" variant="outline">
                <Link to="/farms">
                  <Sprout aria-hidden="true" />
                  {t("landing.ctaFarms")}
                </Link>
              </Button>
            </div>
          </div>

          <div className="card-soft mx-auto w-full max-w-md p-5 shadow-lift md:rotate-1">
            <p className="text-sm font-bold tracking-wide text-muted-foreground uppercase">
              {t("landing.sampleLabel")}
            </p>
            <p className="mt-3 rounded-2xl rounded-tl-sm bg-gold-soft px-4 py-3 text-xl leading-snug font-semibold">
              {t("landing.sampleAdvice")}
            </p>
            <ul className="mt-5 grid grid-cols-4 gap-2">
              {SAMPLE_DAYS.map(({ labelKey, icon: Icon, best }) => (
                <li
                  key={labelKey}
                  className={
                    best
                      ? "flex flex-col items-center gap-1.5 rounded-xl border border-gold bg-gold-soft px-1 py-3 text-sm font-bold ring-2 ring-gold"
                      : "flex flex-col items-center gap-1.5 rounded-xl border border-sky/20 bg-sky-soft px-1 py-3 text-sm font-semibold"
                  }
                >
                  <span className="max-w-full truncate">{t(labelKey)}</span>
                  <Icon
                    className={best ? "size-7 text-gold" : "size-7 text-sky"}
                    aria-hidden="true"
                  />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="border-y border-border bg-card">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-3xl font-bold sm:text-4xl">{t("landing.howTitle")}</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, titleKey, textKey }, index) => (
              <li key={titleKey} className="rounded-3xl border border-border bg-background p-6">
                <div className="flex items-center gap-3">
                  <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                    <Icon className="size-7" aria-hidden="true" />
                  </span>
                  <span className="font-display text-4xl font-bold text-gold">{index + 1}</span>
                </div>
                <h3 className="mt-4 text-xl font-semibold">{t(titleKey)}</h3>
                <p className="mt-2 text-lg text-muted-foreground">{t(textKey)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="grid items-center gap-6 rounded-3xl bg-primary p-6 text-primary-foreground sm:p-10 md:grid-cols-[auto_minmax(0,1fr)] md:gap-10">
          <LogoMark className="size-20 rounded-3xl ring-2 ring-gold md:size-28" />
          <div>
            <h2 className="text-3xl font-bold sm:text-4xl">{t("landing.nameTitle")}</h2>
            <p className="mt-3 max-w-2xl text-xl leading-relaxed">{t("landing.nameText")}</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-16">
        <h2 className="text-3xl font-bold sm:text-4xl">{t("landing.impactTitle")}</h2>
        <ul className="mt-8 grid gap-4 md:grid-cols-3">
          {IMPACT.map(({ value, labelKey }) => (
            <li key={labelKey} className="card-soft p-6">
              <p className="font-display text-5xl font-bold text-primary">{value}</p>
              <p className="mt-2 text-lg text-muted-foreground">{t(labelKey)}</p>
            </li>
          ))}
        </ul>
        <Button asChild size="xl" variant="gold" className="mt-10 w-full sm:w-auto">
          <Link to="/diagnose">
            {t("landing.ctaDiagnose")}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </section>
    </div>
  );
}
