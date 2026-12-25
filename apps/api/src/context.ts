import type { Auth, SessionBundle } from "./auth";
import type { Db } from "./db";
import type { Env } from "./env";
import { getClientIp, hashIp } from "./lib/crypto";
import type { EmailProvider } from "./lib/email";
import type { StorageProvider } from "./lib/storage";

export interface Context {
  env: Env;
  db: Db;
  auth: Auth;
  email: EmailProvider;
  storage: StorageProvider;
  request: Request;
  ip: string | null;
  userAgent: string | null;
  waitUntil: (promise: Promise<unknown>) => void;
  /** Lazily resolves the session so public procedures pay nothing. */
  getSession: () => Promise<SessionBundle | null>;
  /** Lazily hashes the client IP (never stores raw IPs). */
  getIpHash: () => Promise<string | null>;
}

export function createContext(opts: {
  env: Env;
  db: Db;
  auth: Auth;
  email: EmailProvider;
  storage: StorageProvider;
  request: Request;
  waitUntil: (promise: Promise<unknown>) => void;
}): Context {
  const ip = getClientIp(opts.request);
  const userAgent = opts.request.headers.get("user-agent");

  let sessionPromise: Promise<SessionBundle | null> | undefined;
  let ipHashPromise: Promise<string | null> | undefined;

  return {
    env: opts.env,
    db: opts.db,
    auth: opts.auth,
    email: opts.email,
    storage: opts.storage,
    request: opts.request,
    ip,
    userAgent,
    waitUntil: opts.waitUntil,
    getSession: () => {
      sessionPromise ??= opts.auth.api.getSession({
        headers: opts.request.headers,
      });
      return sessionPromise;
    },
    getIpHash: () => {
      ipHashPromise ??= hashIp(opts.env.IP_HASH_SALT, ip);
      return ipHashPromise;
    },
  };
}
