/**
 * Cloudflare Worker bindings and secrets (PLAN.md section 7).
 * Secrets are injected with `wrangler secret put` or `.dev.vars`.
 */
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;

  BETTER_AUTH_SECRET: string;
  TURNSTILE_SECRET: string;
  IP_HASH_SALT: string;
  /** Optional PBKDF2 override (defaults to 100_000). See Phase 1 CPU note. */
  PBKDF2_ITERATIONS?: string;

  // Phase 3 / Phase 4 (optional until configured)
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  CLOUDINARY_CLOUD_NAME?: string;
  CLOUDINARY_API_KEY?: string;
  CLOUDINARY_API_SECRET?: string;

  ENVIRONMENT: string;
  API_URL: string;
  WEB_ORIGIN: string;
  /** Public site origin used for sitemap/RSS/canonical links. Defaults to WEB_ORIGIN. */
  SITE_URL?: string;
}

export function isProduction(env: Env): boolean {
  return env.ENVIRONMENT === "production";
}

export function isDevLike(env: Env): boolean {
  return env.ENVIRONMENT !== "production";
}
