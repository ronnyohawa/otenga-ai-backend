import { Check, Copy, Send } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import { whatsappShareUrl } from "@/lib/share";

/** The farmer message as a WhatsApp-style bubble, with copy and share. */
export function FarmerMessage({ text }: { text: string }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="card-soft overflow-hidden">
      <h2 className="px-4 pt-4 text-xl font-semibold sm:px-6 sm:pt-6">
        {t("diagnose.messageTitle")}
      </h2>
      <div className="mt-4 bg-chat-bg px-4 py-5 sm:px-6">
        <p className="ml-auto max-w-[32rem] rounded-2xl rounded-tr-sm bg-chat-out px-4 py-3 text-lg leading-relaxed whitespace-pre-line shadow-soft">
          {text}
        </p>
      </div>
      <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-6">
        <Button type="button" size="xl" variant="outline" onClick={copy}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          <span aria-live="polite">{copied ? t("common.copied") : t("common.copy")}</span>
        </Button>
        <Button asChild size="xl" variant="whatsapp">
          <a href={whatsappShareUrl(text)} target="_blank" rel="noreferrer">
            <Send aria-hidden="true" />
            {t("common.shareWhatsApp")}
          </a>
        </Button>
      </div>
    </section>
  );
}
