import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { schema } from "@company/db";
import type { EmailProvider } from "../src/lib/email";
import type { StorageProvider } from "../src/lib/storage";

export type TestRole = "super_admin" | "admin" | "editor" | "staff";

export interface TestUser {
  id: string;
  name: string;
  email: string;
  role: TestRole;
  banned: boolean;
  twoFactorEnabled: boolean;
}

export function makeTestDb() {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const dir = join(import.meta.dir, "..", "migrations");
  const files = readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    sqlite.exec(readFileSync(join(dir, file), "utf8"));
  }
  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}

export function makeCtx(opts: {
  db?: unknown;
  session?: { user: TestUser } | null;
  sessionId?: string;
  email?: EmailProvider;
  storage?: StorageProvider;
  waitUntil?: (promise: Promise<unknown>) => void;
  ipHash?: string | null;
  env?: Record<string, unknown>;
  userAgent?: string | null;
}) {
  const defaultEmail: EmailProvider = {
    name: "test",
    async send() {
      return { id: "test-message" };
    },
  };
  const defaultStorage: StorageProvider = {
    name: "mock",
    cloudName: "mock",
    async signUpload(folder: "portfolio" | "blog" = "portfolio") {
      return {
        cloudName: "mock",
        apiKey: "mock",
        timestamp: 1,
        folder,
        resourceType: "image" as const,
        allowedFormats: "jpg,jpeg,png,webp,gif,avif",
        maxBytes: 5_000_000,
        signature: "mock-sig",
      };
    },
  };
  return {
    env: {
      ENVIRONMENT: "staging",
      WEB_ORIGIN: "http://localhost:8787",
      API_URL: "http://localhost:8787",
      BETTER_AUTH_SECRET: "x",
      TURNSTILE_SECRET: "x",
      IP_HASH_SALT: "x",
      ...opts.env,
    },
    db: opts.db ?? ({} as never),
    auth: {} as never,
    request: new Request("http://localhost:8787/trpc"),
    ip: null,
    userAgent: opts.userAgent === undefined ? "bun-test" : opts.userAgent,
    email: opts.email ?? defaultEmail,
    storage: opts.storage ?? defaultStorage,
    waitUntil: opts.waitUntil ?? ((promise: Promise<unknown>) => void promise),
    getSession: async () =>
      opts.session ? { user: opts.session.user, session: { id: opts.sessionId ?? "sess" } } : null,
    getIpHash: async () => opts.ipHash ?? null,
  };
}

export const baseUser: TestUser = {
  id: "u1",
  name: "Tester",
  email: "t@example.com",
  role: "staff",
  banned: false,
  twoFactorEnabled: true,
};
