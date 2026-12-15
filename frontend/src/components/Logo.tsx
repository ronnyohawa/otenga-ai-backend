import { cn } from "@/lib/utils";

/** Eagle eye inside a leaf, under a gold brow. Mirrors public/favicon.svg. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-10", className)} aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="var(--primary)" />
      <path
        d="M12 23C24 11 44 9 57 17"
        fill="none"
        stroke="var(--gold)"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path d="M7 38C18 21 44 17 58 27C50 45 24 51 7 38Z" fill="var(--background)" />
      <circle cx="34" cy="34" r="9.5" fill="var(--gold)" />
      <circle cx="34" cy="34" r="4.5" fill="var(--foreground)" />
      <circle cx="36.2" cy="31.8" r="1.5" fill="var(--background)" />
    </svg>
  );
}

export function Logo({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark {...(markClassName ? { className: markClassName } : {})} />
      <span className="font-display text-xl font-bold tracking-tight text-primary">
        Otenga <span className="text-foreground">AI</span>
      </span>
    </span>
  );
}
