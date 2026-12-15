import { createFileRoute } from "@tanstack/react-router";
import { Lightbulb, Sprout, TriangleAlert, UserRound } from "lucide-react";

import { useLanguage } from "@/i18n/LanguageContext";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — Otenga AI" },
      {
        name: "description",
        content:
          "The problem Otenga AI solves for smallholder farmers in Kenya, how it works, the team, and the Food & Climate track.",
      },
      { property: "og:title", content: "About — Otenga AI" },
      {
        property: "og:description",
        content:
          "The problem Otenga AI solves for smallholder farmers in Kenya, how it works, the team, and the Food & Climate track.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AboutPage,
});

// TODO(team): replace with the real team. Set `name` and `role` for each member and
// add a photo; while a field is null the card shows a placeholder.
const TEAM: { name: string | null; role: string | null }[] = [
  { name: null, role: null },
  { name: null, role: null },
  { name: null, role: null },
  { name: null, role: null },
  { name: null, role: null },
];

function AboutPage() {
  const { t } = useLanguage();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
      <h1 className="text-4xl font-bold sm:text-5xl">{t("about.title")}</h1>
      <p className="mt-2 font-display text-xl text-primary">{t("common.tagline")}</p>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <section className="card-soft p-5 sm:p-7">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-gold-soft">
            <TriangleAlert className="size-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-2xl font-semibold">{t("about.problemTitle")}</h2>
          <p className="mt-2 text-lg leading-relaxed text-muted-foreground">
            {t("about.problemText")}
          </p>
        </section>
        <section className="card-soft p-5 sm:p-7">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-primary">
            <Lightbulb className="size-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-2xl font-semibold">{t("about.solutionTitle")}</h2>
          <p className="mt-2 text-lg leading-relaxed text-muted-foreground">
            {t("about.solutionText")}
          </p>
        </section>
      </div>

      <section className="mt-12">
        <h2 className="text-3xl font-bold">{t("about.teamTitle")}</h2>
        <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {TEAM.map((member, index) => (
            <li key={index} className="card-soft p-4 text-center">
              <div
                role="img"
                aria-label={t("about.photoPlaceholder")}
                className="mx-auto flex aspect-square w-full max-w-28 items-center justify-center rounded-full border-2 border-dashed border-input bg-muted text-muted-foreground"
              >
                <UserRound className="size-10" aria-hidden="true" />
              </div>
              <h3 className="mt-3 font-sans text-lg leading-tight font-bold">
                {member.name ?? t("about.memberName", { n: index + 1 })}
              </h3>
              <p className="mt-1 text-base text-muted-foreground">
                {member.role ?? t("about.memberRole")}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12 grid items-center gap-5 rounded-3xl bg-primary p-6 text-primary-foreground sm:p-10 md:grid-cols-[auto_minmax(0,1fr)]">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-gold text-gold-foreground">
          <Sprout className="size-8" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-3xl font-bold">{t("about.trackTitle")}</h2>
          <p className="mt-2 max-w-2xl text-xl leading-relaxed">{t("about.trackText")}</p>
        </div>
      </section>
    </div>
  );
}
