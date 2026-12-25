import type { MiddlewareHandler } from "hono";
import type { Env } from "../env";
import { createDb } from "../db";
import type { Db } from "../lib/audit";
import { getClientIp } from "../lib/crypto";
import {
  getLoginLock,
  isFailedSignInResponse,
  loginAttemptKey,
  recordLoginFailure,
} from "../lib/login-lockout";

const PROTECTED_AUTH_PATHS = new Set([
  "/api/auth/sign-in/email",
  "/api/auth/two-factor/verify-totp",
  "/api/auth/two-factor/verify-backup-code",
]);

async function readSignInEmail(request: Request): Promise<string | null> {
  try {
    const body = (await request.clone().json()) as { email?: unknown };
    return typeof body.email === "string" ? body.email : null;
  } catch {
    return null;
  }
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("=") || "");
  }
  return null;
}

async function lockKey(env: Env, path: string, request: Request): Promise<string | null> {
  if (path === "/api/auth/sign-in/email") {
    const email = await readSignInEmail(request);
    return email ? loginAttemptKey(env.IP_HASH_SALT, email) : null;
  }
  // 2FA verification: key by pending 2FA user token (cookie) + IP + endpoint.
  // The cookie is set by Better Auth during sign-in when 2FA is required.
  const ip = getClientIp(request) ?? "unknown";
  const pending = readCookie(request, "balerion.two_factor") ?? "no-pending";
  return loginAttemptKey(env.IP_HASH_SALT, `2fa:${pending}:${ip}:${path}`);
}

export function loginAttemptLock(opts?: {
  getDb?: (env: Env) => Db;
  now?: () => Date;
}): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    if (c.req.method !== "POST" || !PROTECTED_AUTH_PATHS.has(c.req.path)) {
      return next();
    }

    const key = await lockKey(c.env, c.req.path, c.req.raw);
    if (!key) return next();

    const db = (opts?.getDb ?? createDb)(c.env);
    const now = opts?.now ?? (() => new Date());
    const state = await getLoginLock(db, key, now());

    if (state.locked) {
      c.header("Retry-After", String(state.retryAfterSeconds));
      return c.json({ error: "Too many attempts. Try again later." }, 429);
    }

    await next();

    if (isFailedSignInResponse(c.res.status)) {
      const updated = await recordLoginFailure(db, key, now());
      if (updated.locked) c.res.headers.set("Retry-After", String(updated.retryAfterSeconds));
    }
    return undefined;
  };
}
