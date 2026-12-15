import type { Request, Response, NextFunction } from "express";
import { config } from "../config.js";

/** If OTENGA_API_KEY is set, require "Authorization: Bearer <key>". */
export function requireApiKey(req: Request, res: Response, next: NextFunction) {
  if (!config.OTENGA_API_KEY) return next();
  const header = req.header("authorization") ?? "";
  if (header === `Bearer ${config.OTENGA_API_KEY}`) return next();
  res.status(401).json({ error: "Unauthorized" });
}
