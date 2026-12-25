import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { schema } from "@company/db";
import { makeTestDb } from "./helpers";
import {
  LOGIN_FAILURE_WINDOW_MS,
  getLoginLock,
  isFailedSignInResponse,
  lockMsForFailures,
  loginAttemptKey,
  recordLoginFailure,
} from "../src/lib/login-lockout";

const KEY = "test-login-key";
const START = new Date("2026-01-01T00:00:00.000Z");

describe("login failure backoff", () => {
  test("loginAttemptKey hashes the email and does not expose it", async () => {
    const key = await loginAttemptKey("salt", "User@Example.com");
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(key).not.toContain("user@example.com");
    expect(key).toBe(await loginAttemptKey("salt", "user@example.com"));
    expect(key).not.toBe(await loginAttemptKey("other", "user@example.com"));
  });

  test("locks after repeated failures and increases backoff", async () => {
    const { db } = makeTestDb();
    let now = START;

    for (let i = 0; i < 4; i++) {
      const state = await recordLoginFailure(db, KEY, now);
      expect(state.locked).toBe(false);
      expect(state.failureCount).toBe(i + 1);
    }

    const fifth = await recordLoginFailure(db, KEY, now);
    expect(fifth.locked).toBe(true);
    expect(fifth.retryAfterSeconds).toBe(30);

    const locked = await getLoginLock(db, KEY, new Date(now.getTime() + 1_000));
    expect(locked.locked).toBe(true);
    expect(locked.retryAfterSeconds).toBeGreaterThan(0);

    const afterLock = new Date(now.getTime() + 31_000);
    expect((await getLoginLock(db, KEY, afterLock)).locked).toBe(false);
    const sixth = await recordLoginFailure(db, KEY, afterLock);
    expect(sixth.failureCount).toBe(6);
    expect(sixth.retryAfterSeconds).toBe(60);
  });

  test("old failures are ignored without a success-path write", async () => {
    const { db } = makeTestDb();
    await recordLoginFailure(db, KEY, START);

    const soon = new Date(START.getTime() + 60_000);
    expect((await getLoginLock(db, KEY, soon)).failureCount).toBe(1);

    const later = new Date(START.getTime() + LOGIN_FAILURE_WINDOW_MS + 1);
    expect((await getLoginLock(db, KEY, later)).failureCount).toBe(0);

    const rowsBefore = db.select().from(schema.loginAttempts).all();
    expect(rowsBefore).toHaveLength(1);

    const reset = await recordLoginFailure(db, KEY, later);
    expect(reset.failureCount).toBe(1);
    const row = db
      .select()
      .from(schema.loginAttempts)
      .where(eq(schema.loginAttempts.key, KEY))
      .get();
    expect(Math.abs(row!.firstFailedAt.getTime() - later.getTime())).toBeLessThanOrEqual(1000);
  });

  test("backoff caps at 15 minutes and only 4xx responses count", () => {
    expect(lockMsForFailures(5)).toBe(30_000);
    expect(lockMsForFailures(6)).toBe(60_000);
    expect(lockMsForFailures(100)).toBe(15 * 60_000);
    expect(isFailedSignInResponse(401)).toBe(true);
    expect(isFailedSignInResponse(400)).toBe(true);
    expect(isFailedSignInResponse(200)).toBe(false);
    expect(isFailedSignInResponse(500)).toBe(false);
  });
});
