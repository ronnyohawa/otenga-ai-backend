import { Router } from "express";
import { z } from "zod";
import { anthropic, chatParams } from "../claude.js";

const ChatBody = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(100_000),
      }),
    )
    .min(1)
    .refine((m) => m[m.length - 1].role === "user", "Last message must be from the user"),
  system: z.string().max(20_000).optional(),
});

export const chatRouter = Router();

/** POST /api/chat — returns the full reply as JSON. */
chatRouter.post("/", async (req, res, next) => {
  try {
    const body = ChatBody.parse(req.body);
    const message = await anthropic.beta.messages
      .stream(chatParams(body.messages, body.system))
      .finalMessage();

    if (message.stop_reason === "refusal") {
      return res.status(422).json({ error: "The request was declined by the AI model." });
    }
    const text = message.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("");

    res.json({ reply: text, model: message.model, usage: message.usage, stop_reason: message.stop_reason });
  } catch (err) {
    next(err);
  }
});

/** POST /api/chat/stream — streams the reply as Server-Sent Events. */
chatRouter.post("/stream", async (req, res, next) => {
  let body: z.infer<typeof ChatBody>;
  try {
    body = ChatBody.parse(req.body);
  } catch (err) {
    return next(err);
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  const send = (event: string, data: unknown) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const stream = anthropic.beta.messages.stream(chatParams(body.messages, body.system));
  req.on("close", () => stream.abort());

  try {
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        send("delta", { text: event.delta.text });
      }
    }
    const final = await stream.finalMessage();
    send("done", { model: final.model, usage: final.usage, stop_reason: final.stop_reason });
  } catch (err) {
    if (!stream.aborted) {
      console.error("Stream error:", err);
      send("error", { error: "AI provider error" });
    }
  } finally {
    res.end();
  }
});
