import type { Context, Next } from "hono";
import { cors } from "hono/cors";
import { fail } from "../utils/response";
import { ValidationError } from "../utils/validation";
import { ShopifyClientError } from "../lib/shopify-client";

export const corsMiddleware = cors({
  origin: "*",
  allowMethods: ["GET", "POST", "OPTIONS"],
  allowHeaders: ["Content-Type", "Authorization", "X-RapidAPI-Key"],
  maxAge: 86400,
});

const hits = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;

export async function rateLimitMiddleware(c: Context, next: Next): Promise<Response | void> {
  const key =
    c.req.header("x-rapidapi-user") ||
    c.req.header("cf-connecting-ip") ||
    "unknown";

  const now = Date.now();
  let entry = hits.get(key);

  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    hits.set(key, entry);
  }

  entry.count++;

  if (entry.count > MAX_PER_WINDOW) {
    return fail(c, "RATE_LIMIT", "Too many requests. Please wait.", 429);
  }

  await next();
}

export async function errorHandler(err: Error, c: Context): Promise<Response> {
  if (err instanceof ValidationError) {
    return fail(c, "VALIDATION_ERROR", err.message, 422);
  }
  if (err instanceof ShopifyClientError) {
    return fail(c, "STORE_ERROR", err.message, 422);
  }

  console.error("Unhandled error:", err.message, err.stack);
  return fail(c, "INTERNAL_ERROR", "An unexpected error occurred", 500);
}
