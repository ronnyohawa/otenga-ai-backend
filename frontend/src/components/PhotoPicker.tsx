import { Camera, Lightbulb, RefreshCw } from "lucide-react";

import { useObjectUrl } from "@/hooks/use-object-url";

interface PhotoPickerProps {
  id: string;
  file: File | null;
  onChange: (file: File) => void;
  /** Open the phone camera instead of the gallery. */
  useCamera: boolean;
  tip: string;
  pickLabel: string;
  changeLabel: string;
  alt: string;
}

export function PhotoPicker({
  id,
  file,
  onChange,
  useCamera,
  tip,
  pickLabel,
  changeLabel,
  alt,
}: PhotoPickerProps) {
  const previewUrl = useObjectUrl(file);

  return (
    <div className="space-y-3">
      {previewUrl ? (
        <img
          src={previewUrl}
          alt={alt}
          className="max-h-80 w-full rounded-2xl border border-border bg-muted object-contain"
        />
      ) : null}

      <label
        htmlFor={id}
        className={
          previewUrl
            ? "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-input bg-background px-6 text-lg font-semibold focus-within:ring-3 focus-within:ring-ring hover:bg-accent"
            : "flex min-h-40 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-primary/40 bg-secondary/50 px-6 py-6 text-center text-xl font-semibold text-primary focus-within:ring-3 focus-within:ring-ring hover:bg-secondary"
        }
      >
        {previewUrl ? (
          <RefreshCw className="size-5" aria-hidden="true" />
        ) : (
          <span className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Camera className="size-8" aria-hidden="true" />
          </span>
        )}
        {previewUrl ? changeLabel : pickLabel}
        <input
          id={id}
          type="file"
          accept="image/*"
          {...(useCamera ? { capture: "environment" as const } : {})}
          className="sr-only"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            if (picked) onChange(picked);
            event.target.value = "";
          }}
        />
      </label>

      <p className="flex items-start gap-2 rounded-xl bg-gold-soft px-3 py-2.5 text-base">
        <Lightbulb className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        {tip}
      </p>
    </div>
  );
}
