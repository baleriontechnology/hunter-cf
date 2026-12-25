import type { MiddlewareHandler } from "hono";
import type { Env } from "../env";
import { isProduction } from "../env";

const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com https://imagedelivery.net",
  "font-src 'self' data:",
  "connect-src 'self' https://challenges.cloudflare.com https://api.cloudinary.com",
  "frame-src https://challenges.cloudflare.com",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

export const securityHeaders: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set("Content-Security-Policy", CSP);
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "DENY");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), interest-cohort=()");
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  if (isProduction(c.env)) {
    h.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
};

/**
 * Origin check for state-changing requests. Same-origin deployment in
 * production, plus the configured dev origins. Requests without an Origin
 * header (same-origin GETs, non-browser clients) are allowed through; Better
 * Auth still validates its own cookies/CSRF.
 */
export function originAllowed(env: Env, origin: string | null, requestUrl: string): boolean {
  if (!origin) return true;
  const allowed = new Set<string>([env.WEB_ORIGIN, env.API_URL]);
  try {
    allowed.add(new URL(requestUrl).origin);
  } catch {
    /* ignore malformed url */
  }
  return allowed.has(origin);
}

export const csrfOriginGuard: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const method = c.req.method.toUpperCase();
  const mutating = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  if (mutating) {
    const origin = c.req.header("origin") ?? null;
    if (!originAllowed(c.env, origin, c.req.url)) {
      return c.json({ error: "Invalid origin" }, 403);
    }
  }
  return next();
};
