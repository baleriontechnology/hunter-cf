import { Hono } from "hono";
import { cors } from "hono/cors";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { and, eq, lt, lte } from "drizzle-orm";
import { schema } from "@company/db";
import type { Env } from "./env";
import { isProduction, isDevLike } from "./env";
import { createAuth } from "./auth";
import { createDb } from "./db";
import { createContext } from "./context";
import { appRouter } from "./routers";
import { csrfOriginGuard, securityHeaders } from "./middleware/security";
import { cleanupExpiredRateLimits, rateLimit } from "./middleware/rate-limit";
import { loginAttemptLock } from "./middleware/login-lockout";
import { hashPassword, verifyPassword } from "./lib/password";
import { createEmailProvider } from "./lib/email";
import { createStorageProvider } from "./lib/storage";
import { buildRssXml, buildSitemapXml } from "./lib/feeds";
import { cleanupOldDailyStats } from "./lib/analytics";
import { cleanupExpiredLoginAttempts } from "./lib/login-lockout";
import { verifyTurnstile } from "./lib/turnstile";
import { getClientIp } from "./lib/crypto";

const app = new Hono<{ Bindings: Env }>();

const MAX_BODY_BYTES = 1_000_000; // 1 MB; media uploads go straight to Cloudinary

app.use("*", securityHeaders);
app.use("*", csrfOriginGuard);
app.use("*", (c, next) =>
  cors({
    origin: (origin, ctx) => {
      const allowed = [ctx.env.WEB_ORIGIN, ctx.env.API_URL];
      return allowed.includes(origin) ? origin : null;
    },
    credentials: true,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["content-type", "authorization", "x-turnstile-token"],
    maxAge: 600,
  })(c, next),
);

app.use("*", async (c, next) => {
  const method = c.req.method.toUpperCase();
  const mutating = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  const declared = Number(c.req.header("content-length") ?? "0");
  if (mutating && Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return c.json({ error: "Payload too large" }, 413);
  }
  return next();
});

const authLimiter = rateLimit({ windowMs: 60_000, max: 30, name: "auth" });
const trpcLimiter = rateLimit({ windowMs: 60_000, max: 120, name: "trpc" });
const publicLimiter = rateLimit({ windowMs: 60_000, max: 10, name: "public" });
const analyticsLimiter = rateLimit({ windowMs: 60_000, max: 30, name: "analytics" });
const devLimiter = rateLimit({ windowMs: 60_000, max: 5, name: "dev" });

app.use("/api/auth/*", (c, next) => authLimiter(c, next));
app.use("/api/auth/*", async (c, next) => {
  if (c.req.method === "POST" && c.req.path === "/api/auth/sign-in/email" && c.env.TURNSTILE_SECRET) {
    const token = c.req.header("x-turnstile-token")?.trim() ?? "";
    if (!token) return c.json({ message: "Turnstile verification is required." }, 400);
    const result = await verifyTurnstile(c.env.TURNSTILE_SECRET, token, getClientIp(c.req.raw));
    if (!result.ok) return c.json({ message: "Turnstile verification failed." }, 403);
  }
  return next();
});
app.use("/api/auth/*", loginAttemptLock());
app.use("/trpc/*", (c, next) => {
  const limiter = c.req.path.includes("/public.analytics.track")
    ? analyticsLimiter
    : c.req.path.includes("/public.")
      ? publicLimiter
      : trpcLimiter;
  return limiter(c, next);
});
app.use("/__dev/*", (c, next) => devLimiter(c, next));

// Better Auth (email + password, admin + 2FA plugins).
app.on(["GET", "POST"], "/api/auth/*", (c) => createAuth(c.env).handler(c.req.raw));

// tRPC API.
app.all("/trpc/*", async (c) => {
  const env = c.env;
  const db = createDb(env);
  const auth = createAuth(env);
  const res = await fetchRequestHandler({
    endpoint: "/trpc",
    req: c.req.raw,
    router: appRouter,
    createContext: () =>
      createContext({
        env,
        db,
        auth,
        email: createEmailProvider(env),
        storage: createStorageProvider(env),
        request: c.req.raw,
        waitUntil: (promise) => c.executionCtx.waitUntil(promise),
      }),
    onError: ({ error, path, type }) => {
      if (isDevLike(env) && error.code === "INTERNAL_SERVER_ERROR") {
        console.error(`[trpc] ${type} ${path} failed: ${error.code}`);
      }
    },
  });
  // Public read endpoints: short cache hint (Phase 4/5). Mutations/admin are not cached.
  // No cookies are set on these public responses and they do not vary by auth.
  if (
    c.req.method === "GET" &&
    (c.req.path.startsWith("/trpc/public.portfolio.") ||
      c.req.path.startsWith("/trpc/public.blog."))
  ) {
    const headers = new Headers(res.headers);
    headers.set("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
  return res;
});

app.get("/health", (c) => c.json({ ok: true, env: c.env.ENVIRONMENT }));

function siteUrl(env: Env): string {
  return (env.SITE_URL ?? env.WEB_ORIGIN).replace(/\/+$/, "");
}

app.get("/sitemap.xml", async (c) => {
  const xml = await buildSitemapXml(createDb(c.env), siteUrl(c.env));
  return c.body(xml, 200, {
    "Content-Type": "application/xml; charset=utf-8",
    "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
  });
});

app.get("/rss.xml", async (c) => {
  const xml = await buildRssXml(createDb(c.env), siteUrl(c.env));
  return c.body(xml, 200, {
    "Content-Type": "application/rss+xml; charset=utf-8",
    "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600",
  });
});

// Dev-only CPU probe for the password hasher (PLAN.md Phase 1). Never available in production.
app.get("/__dev/*", async (c) => {
  if (isProduction(c.env)) return c.notFound();
  if (c.req.path !== "/__dev/hash-test") return c.notFound();
  const password = "correct horse battery staple";
  const hashStart = performance.now();
  const hash = await hashPassword(password);
  const hashMs = performance.now() - hashStart;
  const verifyStart = performance.now();
  const ok = await verifyPassword(password, hash);
  const verifyMs = performance.now() - verifyStart;
  return c.json({
    hashMs: Math.round(hashMs * 100) / 100,
    verifyMs: Math.round(verifyMs * 100) / 100,
    ok,
  });
});

// SPA fallback: serve the built React app / static assets.
app.get("*", (c) => {
  if (c.env.ASSETS) return c.env.ASSETS.fetch(c.req.raw);
  return c.text("Not found", 404);
});

app.onError((err, c) => {
  const message = err instanceof Error ? err.message : "unknown";
  // Never log stacks, request bodies, or secrets.
  console.error(`Unhandled error: ${message}`);
  return c.json({ error: "Internal server error" }, 500);
});

export async function publishScheduledPosts(env: Env, now = new Date()): Promise<number> {
  const db = createDb(env);
  // Cheap single indexed update: only rows already due for publish.
  const res = await db
    .update(schema.blogPosts)
    .set({ status: "published", publishedAt: now, updatedAt: now })
    .where(and(eq(schema.blogPosts.status, "scheduled"), lte(schema.blogPosts.scheduledAt, now)))
    .returning({ id: schema.blogPosts.id });
  return res.length;
}

export async function runDailyCleanup(env: Env, now = new Date()): Promise<void> {
  const db = createDb(env);
  const auditCutoff = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
  await db.delete(schema.session).where(lt(schema.session.expiresAt, now));
  await db.delete(schema.verification).where(lt(schema.verification.expiresAt, now));
  await db.delete(schema.auditLogs).where(lt(schema.auditLogs.createdAt, auditCutoff));
  await cleanupOldDailyStats(db, now);
  await cleanupExpiredLoginAttempts(db, now);
  await cleanupExpiredRateLimits(db, now);
}

export function shouldRunDailyCleanup(now: Date): boolean {
  // Cron runs every 10 minutes; run cleanup once per day in the 03:00 UTC window.
  return now.getUTCHours() === 3 && now.getUTCMinutes() < 10;
}

async function runScheduledMaintenance(env: Env, now = new Date()): Promise<void> {
  await publishScheduledPosts(env, now);
  if (shouldRunDailyCleanup(now)) await runDailyCleanup(env, now);
}

export default {
  fetch: app.fetch,
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(runScheduledMaintenance(env));
  },
};
