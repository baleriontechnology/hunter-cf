import { describe, expect, test } from "bun:test";
import { schema } from "@company/db";
import { makeTestDb } from "./helpers";
import { cleanupExpiredLoginAttempts } from "../src/lib/login-lockout";

describe("login lockout cleanup", () => {
  test("removes expired unlocked rows and keeps active lock rows", async () => {
    const { db } = makeTestDb();
    const now = new Date("2026-01-02T00:00:00Z");
    const old = new Date("2026-01-01T00:00:00Z");
    await db.insert(schema.loginAttempts).values([
      {
        key: "expired",
        failureCount: 1,
        firstFailedAt: old,
        lastFailedAt: old,
        lockedUntil: null,
        createdAt: old,
        updatedAt: old,
      },
      {
        key: "active-lock",
        failureCount: 10,
        firstFailedAt: old,
        lastFailedAt: old,
        lockedUntil: new Date("2026-01-02T00:05:00Z"),
        createdAt: old,
        updatedAt: old,
      },
    ]);
    const removed = await cleanupExpiredLoginAttempts(db as never, now);
    expect(removed).toBe(1);
    const rows = await db.select({ key: schema.loginAttempts.key }).from(schema.loginAttempts);
    expect(rows.map((r) => r.key)).toEqual(["active-lock"]);
  });
});
