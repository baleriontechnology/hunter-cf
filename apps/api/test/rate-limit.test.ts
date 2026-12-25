import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { schema } from "@company/db";
import type { Env } from "../src/env";
import { cleanupExpiredRateLimits, rateLimit } from "../src/middleware/rate-limit";
import { makeTestDb } from "./helpers";

const START = new Date("2026-01-01T00:00:00.000Z").getTime();

describe("D1-backed rateLimit", () => {
  test("blocks by hashed IP after the limit and resets in a new window", async () => {
    const { db } = makeTestDb();
    let now = START;
    let calls = 0;
    const app = new Hono<{ Bindings: Env }>();
    app.use(
      "/*",
      rateLimit({
        windowMs: 60_000,
        max: 2,
        name: "auth",
        getDb: () => db as never,
        now: () => now,
      }),
    );
    app.get("/x", (c) => {
      calls++;
      return c.json({ ok: true });
    });

    const env = { IP_HASH_SALT: "salt" } as Env;
    const request = (ip = "203.0.113.7") =>
      app.request("/x", { headers: { "cf-connecting-ip": ip } }, env);

    expect((await request()).status).toBe(200);
    expect((await request()).status).toBe(200);
    const blocked = await request();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect(calls).toBe(2);

    expect((await request("203.0.113.8")).status).toBe(200);
    expect(calls).toBe(3);

    now += 60_000;
    expect((await request()).status).toBe(200);
    expect(calls).toBe(4);
  });

  test("stores hashed keys and removes expired windows", async () => {
    const { db } = makeTestDb();
    const app = new Hono<{ Bindings: Env }>();
    app.use(
      "/*",
      rateLimit({
        windowMs: 60_000,
        max: 1,
        name: "public",
        getDb: () => db as never,
        now: () => START,
      }),
    );
    app.get("/x", (c) => c.json({ ok: true }));

    const env = { IP_HASH_SALT: "salt" } as Env;
    await app.request("/x", { headers: { "cf-connecting-ip": "198.51.100.4" } }, env);

    const rows = await db.select().from(schema.rateLimits);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.key).not.toContain("198.51.100.4");
    expect(rows[0]?.key).toMatch(/^public:[a-f0-9]{64}$/);
    expect(rows[0]?.count).toBe(1);

    await cleanupExpiredRateLimits(db as never, new Date(START + 180_000));
    expect(await db.select().from(schema.rateLimits)).toHaveLength(0);
  });

  test("fails closed when the rate-limit store is unavailable", async () => {
    const app = new Hono<{ Bindings: Env }>();
    app.use(
      "/*",
      rateLimit({
        windowMs: 60_000,
        max: 5,
        name: "auth",
        getDb: () => {
          throw new Error("unavailable");
        },
      }),
    );
    app.get("/x", (c) => c.json({ ok: true }));

    const response = await app.request("/x", { headers: { "cf-connecting-ip": "192.0.2.10" } }, {
      IP_HASH_SALT: "salt",
    } as Env);
    expect(response.status).toBe(503);
  });
});
