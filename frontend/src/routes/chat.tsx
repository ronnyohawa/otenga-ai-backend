import { createFileRoute } from "@tanstack/react-router";
import { Bird, Loader2, Send } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { InlineError } from "@/components/QueryState";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/i18n/LanguageContext";
import { api, streamChat, type ChatMessage } from "@/lib/backend";

export const Route = createFileRoute("/chat")({
  head: () => ({ meta: [{ title: "Ask Otenga — Otenga AI" }] }),
  component: () => (
    <RequireAuth>
      <ChatPage />
    </RequireAuth>
  ),
});

const LANGUAGE_NAMES = { sw: "Kiswahili", luo: "Dholuo", en: "English" } as const;

function ChatPage() {
  const { t, language } = useLanguage();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and React
    // would treat a returned value as a clean-up function.
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const content = text.trim();
    if (!content || busy) return;
    const history: ChatMessage[] = [...messages, { role: "user", content }];
    // The language hint goes to the model only, not into the visible chat.
    const forModel = history.map((m, i) =>
      i === history.length - 1 && language !== "en"
        ? { ...m, content: `${m.content}\n\n(Reply in ${LANGUAGE_NAMES[language]}.)` }
        : m,
    );
    setMessages([...history, { role: "assistant", content: "" }]);
    setText("");
    setBusy(true);
    setError(null);
    try {
      await streamChat(forModel, (piece) =>
        setMessages((current) => {
          const next = [...current];
          const last = next[next.length - 1];
          if (last) next[next.length - 1] = { ...last, content: last.content + piece };
          return next;
        }),
      );
    } catch (streamError) {
      try {
        const { reply } = await api.chat(forModel); // fall back to the non-streaming endpoint
        setMessages([...history, { role: "assistant", content: reply }]);
      } catch {
        setMessages(history);
        setError(streamError);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col px-4 py-6 sm:py-10">
      <h1 className="text-4xl font-bold sm:text-5xl">{t("chat.title")}</h1>
      <p className="mt-2 text-lg text-muted-foreground">{t("chat.intro")}</p>
      <section className="card-soft mt-4 overflow-hidden">
        <div className="flex items-center gap-3 bg-chat-header px-4 py-3 text-primary-foreground">
          <span className="flex size-10 items-center justify-center rounded-full bg-primary-foreground/15">
            <Bird className="size-6" aria-hidden="true" />
          </span>
          <span className="text-lg font-semibold">Otenga AI</span>
        </div>
        <div className="min-h-80 space-y-3 bg-chat-bg px-4 py-4" aria-live="polite">
          {messages.length === 0 ? (
            <p className="text-base text-muted-foreground">{t("chat.empty")}</p>
          ) : null}
          {messages.map((m, i) => (
            <p
              key={i}
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-lg leading-relaxed whitespace-pre-line shadow-soft ${
                m.role === "user" ? "ml-auto rounded-tr-sm bg-chat-out" : "rounded-tl-sm bg-chat-in"
              }`}
            >
              {m.content ? (
                <RichText text={m.content} />
              ) : (
                <Loader2 className="size-5 animate-spin" aria-label={t("chat.thinking")} />
              )}
            </p>
          ))}
          <div ref={end} />
        </div>
        <form onSubmit={send} className="flex items-end gap-2 border-t border-border p-3">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={t("chat.placeholder")}
            aria-label={t("chat.placeholder")}
            className="min-h-12 flex-1 resize-none rounded-xl text-base"
            rows={1}
          />
          <Button
            type="submit"
            size="icon"
            className="size-12 rounded-xl"
            disabled={busy || !text.trim()}
            aria-label={t("chat.send")}
          >
            {busy ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Send aria-hidden="true" />
            )}
          </Button>
        </form>
      </section>
      {error ? (
        <div className="mt-3">
          <InlineError error={error} />
        </div>
      ) : null}
    </div>
  );
}

/** Shows the model's **bold** markdown as bold text; everything else stays plain. */
function RichText({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*[^*]+\*\*)/g)
        .map((part, i) =>
          part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
            <strong key={i}>{part.slice(2, -2)}</strong>
          ) : (
            part
          ),
        )}
    </>
  );
}
