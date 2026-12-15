import type { ReactNode } from "react";

export function StepCard({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="card-soft p-4 sm:p-6">
      <h2 className="flex items-center gap-3 text-xl font-semibold">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-sans text-base font-bold text-primary-foreground">
          {number}
        </span>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}
