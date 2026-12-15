import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config.js";
import { chatRouter } from "./routes/chat.js";
import { requireApiKey } from "./middleware/auth.js";
import { errorHandler } from "./middleware/error.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: config.CORS_ORIGINS.split(",").map((s) => s.trim()) }));
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "otenga-ai-backend", time: new Date().toISOString() });
});

app.use("/api/chat", requireApiKey, chatRouter);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorHandler);

app.listen(config.PORT, () => {
  console.log(`Otenga AI backend listening on http://localhost:${config.PORT}`);
});
