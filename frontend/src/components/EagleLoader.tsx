import { Bird, Sprout } from "lucide-react";

export function EagleLoader({ text }: { text: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-8 px-4 py-20 text-center">
      <div className="relative size-40">
        <div className="absolute inset-3 rounded-full border-2 border-dashed border-gold/60" />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-secondary">
            <Sprout className="size-8 text-primary" aria-hidden="true" />
          </span>
        </div>
        <div className="eagle-orbit absolute inset-0">
          <span className="absolute top-0 left-1/2 flex size-11 -translate-x-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lift">
            <Bird className="size-6" aria-hidden="true" />
          </span>
        </div>
      </div>
      <p className="font-display text-2xl font-semibold">{text}</p>
    </div>
  );
}
