import { and, eq, lte, lt, or, sql } from "drizzle-orm";
import { schema } from "@company/db";
import type { Db } from "./audit";

export type DailyStatEvent = "page_view" | "cta_click" | "lead_submit";

const BOT_UA =
  /bot|crawl|spider|slurp|archiver|monitor|lighthouse|googlebot|bingbot|yandex|baidu|duckduckbot|facebookexternalhit|curl|wget/i;

export function utcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT_UA.test(userAgent);
}

export async function upsertDailyStat(
  db: Db,
  input: { date: string; path: string; event: DailyStatEvent; now?: Date },
): Promise<void> {
  const now = input.now ?? new Date();
  await db
    .insert(schema.dailyStats)
    .values({
      date: input.date,
      path: input.path,
      event: input.event,
      count: 1,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [schema.dailyStats.date, schema.dailyStats.path, schema.dailyStats.event],
      set: {
        count: sql`${schema.dailyStats.count} + 1`,
        updatedAt: now,
      },
    });
}

export function analyticsDateBounds(from: string, to: string) {
  return {
    from: new Date(`${from}T00:00:00.000Z`),
    to: new Date(`${to}T23:59:59.999Z`),
  };
}

interface KnownSlugs {
  blog: Set<string>;
  portfolio: Set<string>;
}

const SLUG_CACHE_TTL_MS = 5 * 60 * 1000;
const slugCacheLimit = 5000;
let slugCache = new WeakMap<object, { expiresAt: number; promise: Promise<KnownSlugs> }>();

export function resetAnalyticsSlugCache(): void {
  slugCache = new WeakMap<object, { expiresAt: number; promise: Promise<KnownSlugs> }>();
}

async function loadKnownSlugs(db: Db, now: Date): Promise<KnownSlugs> {
  const blogRows = await db
    .select({ slug: schema.blogPosts.slug })
    .from(schema.blogPosts)
    .where(
      or(
        eq(schema.blogPosts.status, "published"),
        and(eq(schema.blogPosts.status, "scheduled"), lte(schema.blogPosts.scheduledAt, now)),
      ),
    )
    .limit(slugCacheLimit);
  const portfolioRows = await db
    .select({ slug: schema.portfolioItems.slug })
    .from(schema.portfolioItems)
    .where(eq(schema.portfolioItems.published, true))
    .limit(slugCacheLimit);
  return {
    blog: new Set(blogRows.map((row) => row.slug)),
    portfolio: new Set(portfolioRows.map((row) => row.slug)),
  };
}

function knownSlugsFor(db: Db, now: Date): Promise<KnownSlugs> {
  const key = db as object;
  const cached = slugCache.get(key);
  if (cached && cached.expiresAt > now.getTime()) return cached.promise;
  const promise = loadKnownSlugs(db, now);
  slugCache.set(key, { expiresAt: now.getTime() + SLUG_CACHE_TTL_MS, promise });
  return promise;
}

export async function canonicalAnalyticsPath(db: Db, path: string): Promise<string> {
  if (path === "/blog" || path === "/portfolio" || !/^\/(blog|portfolio)\//.test(path)) {
    return path;
  }
  const match = /^\/(blog|portfolio)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path);
  if (!match) return path;
  const [, prefix, slug] = match;
  const known = await knownSlugsFor(db, new Date());
  if (prefix === "blog" && known.blog.has(slug!)) return path;
  if (prefix === "portfolio" && known.portfolio.has(slug!)) return path;
  return `/${prefix}/_unknown`;
}

export async function cleanupOldDailyStats(db: Db, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 400 * 24 * 60 * 60 * 1000);
  const rows = await db
    .delete(schema.dailyStats)
    .where(lt(schema.dailyStats.date, utcDateString(cutoff)))
    .returning({ date: schema.dailyStats.date });
  return rows.length;
}
