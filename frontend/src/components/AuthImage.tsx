import { ImageOff, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * An image that needs the login token (satellite images, farm photos), loaded with
 * fetch and shown from a blob URL. `load` returns the image Blob or Response.
 */
export function AuthImage({
  load,
  alt,
  className,
  onMeta,
  deps,
}: {
  load: () => Promise<Blob | Response>;
  alt: string;
  className?: string;
  onMeta?: (headers: Headers) => void;
  deps: unknown[];
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    setState("loading");
    load()
      .then(async (res) => {
        const blob = res instanceof Response ? await res.blob() : res;
        if (res instanceof Response) onMeta?.(res.headers);
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
        setState("ready");
      })
      .catch(() => alive && setState("error"));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  if (state === "ready" && url) return <img src={url} alt={alt} className={className} />;
  return (
    <div
      className={cn(
        "flex aspect-square items-center justify-center rounded-xl bg-muted",
        className,
      )}
    >
      {state === "loading" ? (
        <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden="true" />
      ) : (
        <ImageOff className="size-8 text-muted-foreground" aria-label={alt} />
      )}
    </div>
  );
}
