import { createFileRoute } from "@tanstack/react-router";
import { CheckCheck, Mic, Play, QrCode, RotateCcw, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import maizeLeaf from "@/assets/maize-leaf.webp.asset.json";
import { LogoMark } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { WHATSAPP_NUMBER, WHATSAPP_NUMBER_DISPLAY } from "@/config";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/whatsapp")({
  head: () => ({
    meta: [
      { title: "WhatsApp demo — Otenga AI" },
      {
        name: "description",
        content:
          "See how a farmer sends a crop photo to Otenga AI on WhatsApp and gets weather-timed advice back in Kiswahili.",
      },
      { property: "og:title", content: "WhatsApp demo — Otenga AI" },
      {
        property: "og:description",
        content:
          "See how a farmer sends a crop photo to Otenga AI on WhatsApp and gets weather-timed advice back in Kiswahili.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: WhatsAppPage,
});

interface DemoMessage {
  from: "farmer" | "otenga";
  text: string;
  photo?: true;
  time: string;
}

// The pitch conversation. It stays in Kiswahili whatever the page language is.
const MESSAGES: DemoMessage[] = [
  { from: "farmer", text: "Mahindi yangu yana shida", photo: true, time: "08:14" },
  { from: "otenga", text: "Habari! Nimeiona picha yako. Naangalia sasa... 🦅", time: "08:14" },
  {
    from: "otenga",
    text: "Tatizo: Viwavijeshi vamizi.\nMajani yana matundu na kuna kinyesi cha viwavi katikati ya mmea.\nUkali: wastani.",
    time: "08:15",
  },
  {
    from: "otenga",
    text: "La kufanya: nyunyizia dawa ya wadudu ndani ya moyo wa mmea.\n\n⛔ Usinyunyizie leo. Mvua kubwa inakuja kesho na itaosha dawa.\n✅ Nyunyizia Ijumaa asubuhi, kutakuwa kukavu.",
    time: "08:15",
  },
  { from: "farmer", text: "Asante sana! Nitafanya hivyo Ijumaa.", time: "08:17" },
  { from: "otenga", text: "Karibu! Tuma picha nyingine ukiona mabadiliko. 🌽", time: "08:17" },
];

function WhatsAppPage() {
  const { t } = useLanguage();
  const [visibleCount, setVisibleCount] = useState(MESSAGES.length);
  const [playing, setPlaying] = useState(false);
  const [typing, setTyping] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!playing) return;
    const next = MESSAGES[visibleCount];
    if (!next) {
      setPlaying(false);
      return;
    }
    const fromOtenga = next.from === "otenga";
    setTyping(fromOtenga);
    const timer = setTimeout(
      () => {
        setTyping(false);
        setVisibleCount((count) => count + 1);
      },
      fromOtenga ? 1700 : 900,
    );
    return () => clearTimeout(timer);
  }, [playing, visibleCount]);

  useEffect(() => {
    const chat = chatRef.current;
    if (chat) chat.scrollTop = chat.scrollHeight;
  }, [visibleCount, typing]);

  function play() {
    setTyping(false);
    setVisibleCount(0);
    setPlaying(true);
  }

  return (
    <div className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-8 sm:py-12 md:grid-cols-2">
      <div className="order-2 md:order-1">
        <h1 className="text-4xl font-bold sm:text-5xl">{t("whatsapp.title")}</h1>
        <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{t("whatsapp.intro")}</p>

        <Button type="button" size="xl" className="mt-6 w-full sm:w-auto" onClick={play}>
          {playing ? <RotateCcw aria-hidden="true" /> : <Play aria-hidden="true" />}
          {playing ? t("whatsapp.replay") : t("whatsapp.play")}
        </Button>

        <section className="card-soft mt-8 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 p-4 sm:p-5">
          {/* TODO(team): replace this placeholder with the real QR code for the WhatsApp number. */}
          <div className="flex size-28 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-input bg-muted p-2 text-center text-xs text-muted-foreground">
            <QrCode className="size-10" aria-hidden="true" />
            {t("whatsapp.qr")}
          </div>
          <div className="min-w-0">
            <p className="text-lg font-semibold">{t("whatsapp.tryIt")}</p>
            <p className="mt-1 font-display text-2xl font-bold text-primary">
              {WHATSAPP_NUMBER_DISPLAY}
            </p>
            {WHATSAPP_NUMBER ? (
              <Button asChild variant="whatsapp" className="mt-3 h-11 rounded-xl px-4 text-base">
                <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noreferrer">
                  <Send aria-hidden="true" />
                  {t("whatsapp.open")}
                </a>
              </Button>
            ) : null}
          </div>
        </section>
      </div>

      <div className="order-1 mx-auto w-full max-w-[21rem] md:order-2">
        <div className="overflow-hidden rounded-[2.75rem] border-[10px] border-foreground bg-foreground shadow-lift">
          <div className="flex h-[38rem] flex-col overflow-hidden rounded-[2rem] bg-chat-bg">
            <div className="flex items-center gap-3 bg-chat-header px-4 py-3 text-primary-foreground">
              <LogoMark className="size-10 rounded-full" />
              <div className="min-w-0">
                <p className="truncate text-base font-bold">Otenga AI</p>
                <p className="text-xs opacity-90" aria-live="polite">
                  {typing ? t("whatsapp.typing") : t("whatsapp.online")}
                </p>
              </div>
            </div>

            <div
              ref={chatRef}
              role="log"
              aria-label={t("whatsapp.chatLabel")}
              tabIndex={0}
              className="flex-1 space-y-2 overflow-y-auto px-3 py-4 focus-visible:outline-hidden"
            >
              {MESSAGES.slice(0, visibleCount).map((message, index) => {
                const mine = message.from === "farmer";
                return (
                  <div
                    key={index}
                    lang="sw"
                    className={cn(
                      "rise-in w-fit max-w-[85%] rounded-2xl px-2.5 pt-2 pb-1.5 text-[0.95rem] leading-snug shadow-soft",
                      mine ? "ml-auto rounded-tr-sm bg-chat-out" : "rounded-tl-sm bg-chat-in",
                    )}
                  >
                    {message.photo ? (
                      <img
                        src={maizeLeaf.url}
                        alt={t("whatsapp.photoAlt")}
                        width={560}
                        height={560}
                        className="mb-1.5 aspect-square w-56 max-w-full rounded-xl object-cover"
                      />
                    ) : null}
                    <p className="whitespace-pre-line">{message.text}</p>
                    <p className="mt-0.5 flex items-center justify-end gap-1 text-[0.68rem] text-muted-foreground">
                      {message.time}
                      {mine ? <CheckCheck className="size-3.5 text-sky" aria-hidden="true" /> : null}
                    </p>
                  </div>
                );
              })}
              {typing ? (
                <div className="flex w-fit items-center gap-1 rounded-2xl rounded-tl-sm bg-chat-in px-4 py-3.5 shadow-soft">
                  {[0, 1, 2].map((dot) => (
                    <span
                      key={dot}
                      className="typing-dot size-2 rounded-full bg-muted-foreground"
                      style={{ animationDelay: `${dot * 0.18}s` }}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            <div aria-hidden="true" className="flex items-center gap-2 px-3 pb-3">
              <div className="h-11 flex-1 rounded-full bg-chat-in shadow-soft" />
              <span className="flex size-11 items-center justify-center rounded-full bg-chat-header text-primary-foreground">
                <Mic className="size-5" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
