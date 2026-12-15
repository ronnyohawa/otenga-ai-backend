import { Link } from "@tanstack/react-router";
import { Globe, Home, LayoutGrid, LogIn, ScanLine, Sprout, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import { useLanguage } from "@/i18n/LanguageContext";
import { LANGUAGES, isLanguage } from "@/i18n/translate";
import { useAuth } from "@/lib/auth";
import { FIELD_VIEW_URL } from "@/lib/links";

import { Logo } from "./Logo";

// Bottom bar on phones (5 items) and the first part of the desktop menu.
const NAV = [
  { to: "/", labelKey: "nav.home", icon: Home },
  { to: "/diagnose", labelKey: "nav.diagnose", icon: ScanLine },
  { to: "/farms", labelKey: "nav.farms", icon: Sprout },
] as const;

// Field view is the separate drone site; it opens in a new tab so the app stays open.
const FIELD_VIEW = { href: FIELD_VIEW_URL, labelKey: "nav.drone", icon: LayoutGrid } as const;

// Desktop menu and footer only.
const MORE = [
  { to: "/chat", labelKey: "nav.chat" },
  { to: "/whatsapp", labelKey: "nav.whatsapp" },
  { to: "/about", labelKey: "nav.about" },
] as const;

function LanguageSelect() {
  const { language, setLanguage, t } = useLanguage();
  return (
    <label className="flex shrink-0 items-center gap-1.5 rounded-xl border border-input bg-card pl-2.5 text-sm font-medium focus-within:ring-3 focus-within:ring-ring">
      <Globe className="size-4 text-primary" aria-hidden="true" />
      <span className="sr-only">{t("common.language")}</span>
      <select
        value={language}
        onChange={(event) => {
          if (isLanguage(event.target.value)) setLanguage(event.target.value);
        }}
        className="h-11 cursor-pointer rounded-xl bg-transparent pr-2 text-base font-semibold outline-hidden"
      >
        {LANGUAGES.map(({ code, label }) => (
          <option key={code} value={code}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const accountItem = user
    ? ({ to: "/account", labelKey: "nav.account", icon: UserRound } as const)
    : ({ to: "/login", labelKey: "nav.signIn", icon: LogIn } as const);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 md:flex md:justify-between">
          <Link
            to="/"
            className="min-w-0 rounded-lg focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
          >
            <Logo />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {NAV.map(({ to, labelKey }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: to === "/" }}
                className="rounded-lg px-3 py-2 text-base font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
                activeProps={{ className: "bg-secondary text-secondary-foreground" }}
              >
                {t(labelKey)}
              </Link>
            ))}
            <a
              href={FIELD_VIEW.href}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg px-3 py-2 text-base font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
            >
              {t(FIELD_VIEW.labelKey)}
            </a>
            {[...MORE, accountItem].map(({ to, labelKey }) => (
              <Link
                key={to}
                to={to}
                className="rounded-lg px-3 py-2 text-base font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
                activeProps={{ className: "bg-secondary text-secondary-foreground" }}
              >
                {t(labelKey)}
              </Link>
            ))}
          </nav>
          <LanguageSelect />
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-border bg-card px-4 pt-6 pb-24 text-center text-sm text-muted-foreground md:pb-6">
        <nav
          aria-label="More"
          className="mb-3 flex flex-wrap justify-center gap-x-4 gap-y-2 text-base md:hidden"
        >
          {MORE.map(({ to, labelKey }) => (
            <Link
              key={to}
              to={to}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              {t(labelKey)}
            </Link>
          ))}
        </nav>
        {t("common.footer")}
      </footer>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-card/95 backdrop-blur-md md:hidden"
      >
        {NAV.map(({ to, labelKey, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            activeOptions={{ exact: to === "/" }}
            className="flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-[0.7rem] leading-tight font-medium text-muted-foreground focus-visible:bg-accent focus-visible:outline-hidden"
            activeProps={{ className: "text-primary font-bold" }}
          >
            <Icon className="size-6" aria-hidden="true" />
            <span className="max-w-full truncate">{t(labelKey)}</span>
          </Link>
        ))}
        <a
          href={FIELD_VIEW.href}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-[0.7rem] leading-tight font-medium text-muted-foreground focus-visible:bg-accent focus-visible:outline-hidden"
        >
          <FIELD_VIEW.icon className="size-6" aria-hidden="true" />
          <span className="max-w-full truncate">{t(FIELD_VIEW.labelKey)}</span>
        </a>
        <Link
          to={accountItem.to}
          className="flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-[0.7rem] leading-tight font-medium text-muted-foreground focus-visible:bg-accent focus-visible:outline-hidden"
          activeProps={{ className: "text-primary font-bold" }}
        >
          <accountItem.icon className="size-6" aria-hidden="true" />
          <span className="max-w-full truncate">{t(accountItem.labelKey)}</span>
        </Link>
      </nav>
    </div>
  );
}
