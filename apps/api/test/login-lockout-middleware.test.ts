import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { schema } from "@company/db";
import type { Env } from "../src/env";
import { loginAttemptLock } from "../src/middleware/login-lockout";
import { loginAttemptKey } from "../src/lib/login-lockout";
import { makeTestDb } from "./helpers";

const START = new Date("2026-01-01T00:00:00.000Z");

describe("loginAttemptLock", () => {
  test("writes failures only after failed responses and blocks once locked", async () => {
    const { db } = makeTestDb();
    let now = START;
    let failed = true;
    let handlerCalls = 0;
    const app = new Hono<{ Bindings: Env }>();
    app.use(
      "/api/auth/sign-in/email",
      loginAttemptLock({
        getDb: () => db as never,
        now: () => now,
      }),
    );
    app.post("/api/auth/sign-in/email", (c) => {
      handlerCalls++;
      return failed ? c.json({ error: "Invalid email or password" }, 401) : c.json({ ok: true });
    });

    const env = { IP_HASH_SALT: "salt" } as Env;
    const request = () =>
      app.request(
        "/api/auth/sign-in/email",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: "user@example.com", password: "wrong" }),
        },
        env,
      );

    expect((await request()).status).toBe(401);
    expect((await request()).status).toBe(401);
    expect(handlerCalls).toBe(2);

    failed = false;
    expect((await request()).status).toBe(200);
    expect(handlerCalls).toBe(3);

    const key = await loginAttemptKey("salt", "user@example.com");
    const [row] = await db
      .select()
      .from(schema.loginAttempts)
      .where(eq(schema.loginAttempts.key, key));
    expect(row?.failureCount).toBe(2);

    failed = true;
    now = new Date(START.getTime() + 60_000);
    for (let i = 0; i < 3; i++) expect((await request()).status).toBe(401);
    expect(handlerCalls).toBe(6);
    const lockedResponse = await request();
    expect(lockedResponse.status).toBe(429);
    expect(lockedResponse.headers.get("Retry-After")).toBeTruthy();
    expect(handlerCalls).toBe(6);
  });

  test("covers 2FA verify endpoints keyed by pending user + IP + path", async () => {
    const { db } = makeTestDb();
    let now = START;
    let calls = 0;
    const app = new Hono<{ Bindings: Env }>();
    app.use(
      "/api/auth/two-factor/*",
      loginAttemptLock({ getDb: () => db as never, now: () => now }),
    );
    app.post("/api/auth/two-factor/verify-totp", (c) => {
      calls++;
      return c.json({ error: "bad" }, 401);
    });
    app.post("/api/auth/two-factor/verify-backup-code", (c) => {
      calls++;
      return c.json({ error: "bad" }, 401);
    });

    const env = { IP_HASH_SALT: "salt" } as Env;
    const req = (path: string, pending: string, ip = "203.0.113.9") =>
      app.request(
        path,
        {
          method: "POST",
          headers: {
            "cf-connecting-ip": ip,
            "content-type": "application/json",
            cookie: `balerion.two_factor=${pending}`,
          },
          body: "{}",
        },
        env,
      );

    // 5 failures for pending user A lock A only.
    for (let i = 0; i < 5; i++)
      expect((await req("/api/auth/two-factor/verify-totp", "pendingA")).status).toBe(401);
    expect(calls).toBe(5);
    expect((await req("/api/auth/two-factor/verify-totp", "pendingA")).status).toBe(429);
    expect(calls).toBe(5); // blocked before handler

    // Different pending user from same IP is not locked (key includes pending token).
    expect((await req("/api/auth/two-factor/verify-totp", "pendingB")).status).toBe(401);
    expect(calls).toBe(6);

    // Backup-code endpoint is also protected and has its own per-path bucket.
    for (let i = 0; i < 5; i++)
      expect((await req("/api/auth/two-factor/verify-backup-code", "pendingA")).status).toBe(401);
    expect((await req("/api/auth/two-factor/verify-backup-code", "pendingA")).status).toBe(429);
  });
});
