import type { MiddlewareHandler } from "hono";
import { lt, sql } from "drizzle-orm";
import { schema } from "@company/db";
import type { Db } from "../lib/audit";
import type { Env } from "../env";
import { createDb } from "../db";
import { getClientIp, hashIp } from "../lib/crypto";

interface Bucket {
  count: number;
  windowStartMs: number;
}

interface RateLimitOptions {
  windowMs: number;
  max: number;
  name: string;
  getDb?: (env: Env) => Db;
  now?: () => number;
}

async function consumeBucket(db: Db, key: string, now: number, windowMs: number): Promise<Bucket> {
  const windowStartMs = Math.floor(now / windowMs) * windowMs;
  const rows = await db
    .insert(schema.rateLimits)
    .values({ key, count: 1, windowStartMs, updatedAtMs: now })
    .onConflictDoUpdate({
      target: schema.rateLimits.key,
      set: {
        count: sql`case when ${schema.rateLimits.windowStartMs} <> ${windowStartMs} then 1 else ${schema.rateLimits.count} + 1 end`,
        windowStartMs: sql`case when ${schema.rateLimits.windowStartMs} <> ${windowStartMs} then ${windowStartMs} else ${schema.rateLimits.windowStartMs} end`,
        updatedAtMs: now,
      },
    })
    .returning({
      count: schema.rateLimits.count,
      windowStartMs: schema.rateLimits.windowStartMs,
    });
  return rows[0] ?? { count: 1, windowStartMs };
}

export function rateLimit(options: RateLimitOptions): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const now = (options.now ?? (() => Date.now()))();
    const ip = getClientIp(c.req.raw) ?? "unknown";
    const ipHash = (await hashIp(c.env.IP_HASH_SALT, ip)) ?? "unknown";
    const key = `${options.name}:${ipHash}`;

    let bucket: Bucket;
    try {
      const db = (options.getDb ?? createDb)(c.env);
      bucket = await consumeBucket(db, key, now, options.windowMs);
    } catch {
      return c.json({ error: "Service temporarily unavailable" }, 503);
    }

    if (bucket.count > options.max) {
      const retryAfter = Math.max(
        1,
        Math.ceil((bucket.windowStartMs + options.windowMs - now) / 1000),
      );
      c.header("Retry-After", String(retryAfter));
      return c.json({ error: "Too many requests" }, 429);
    }

    return next();
  };
}

export async function cleanupExpiredRateLimits(
  db: Db,
  now: Date = new Date(),
  windowMs = 60_000,
): Promise<void> {
  await db
    .delete(schema.rateLimits)
    .where(lt(schema.rateLimits.windowStartMs, now.getTime() - 2 * windowMs));
}
