import { eq, lt } from "drizzle-orm";
import { schema } from "@company/db";
import type { Db } from "../lib/audit";
import { sha256Hex } from "./crypto";

export const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCK_THRESHOLD = 5;
const BASE_LOCK_MS = 30 * 1000;
const MAX_LOCK_MS = 15 * 60 * 1000;

export interface LoginLockState {
  locked: boolean;
  retryAfterSeconds: number;
  failureCount: number;
}

export function loginAttemptKey(salt: string, email: string): Promise<string> {
  return sha256Hex(`${salt}:login:${email.trim().toLowerCase()}`);
}

export function lockMsForFailures(failureCount: number): number {
  if (failureCount < LOGIN_LOCK_THRESHOLD) return 0;
  const level = failureCount - LOGIN_LOCK_THRESHOLD;
  return Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** level);
}

export async function getLoginLock(
  db: Db,
  key: string,
  now: Date = new Date(),
): Promise<LoginLockState> {
  const [row] = await db
    .select()
    .from(schema.loginAttempts)
    .where(eq(schema.loginAttempts.key, key))
    .limit(1);

  if (!row) return { locked: false, retryAfterSeconds: 0, failureCount: 0 };

  const stale = now.getTime() - row.firstFailedAt.getTime() >= LOGIN_FAILURE_WINDOW_MS;
  if (stale) return { locked: false, retryAfterSeconds: 0, failureCount: 0 };

  const lockedUntil = row.lockedUntil?.getTime() ?? 0;
  if (lockedUntil <= now.getTime()) {
    return { locked: false, retryAfterSeconds: 0, failureCount: row.failureCount };
  }

  return {
    locked: true,
    retryAfterSeconds: Math.max(1, Math.ceil((lockedUntil - now.getTime()) / 1000)),
    failureCount: row.failureCount,
  };
}

export async function recordLoginFailure(
  db: Db,
  key: string,
  now: Date = new Date(),
): Promise<LoginLockState> {
  const existing = await getLoginLock(db, key, now);
  const stale = existing.failureCount === 0 && !existing.locked;
  const failureCount = stale ? 1 : existing.failureCount + 1;
  const firstFailedAt = stale ? now : await getFirstFailedAt(db, key, now);
  const lockMs = lockMsForFailures(failureCount);
  const lockedUntil = lockMs > 0 ? new Date(now.getTime() + lockMs) : null;

  await db
    .insert(schema.loginAttempts)
    .values({
      key,
      failureCount,
      firstFailedAt,
      lastFailedAt: now,
      lockedUntil,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.loginAttempts.key,
      set: {
        failureCount,
        firstFailedAt,
        lastFailedAt: now,
        lockedUntil,
        updatedAt: now,
      },
    });

  const retryAfterSeconds = lockMs > 0 ? Math.ceil(lockMs / 1000) : 0;
  return { locked: retryAfterSeconds > 0, retryAfterSeconds, failureCount };
}

async function getFirstFailedAt(db: Db, key: string, now: Date): Promise<Date> {
  const [row] = await db
    .select({ firstFailedAt: schema.loginAttempts.firstFailedAt })
    .from(schema.loginAttempts)
    .where(eq(schema.loginAttempts.key, key))
    .limit(1);
  return row?.firstFailedAt ?? now;
}

export function isFailedSignInResponse(status: number): boolean {
  return status >= 400 && status < 500;
}

export async function cleanupExpiredLoginAttempts(db: Db, now: Date = new Date()): Promise<number> {
  // Remove rows whose failure window expired and that are not actively locked.
  const cutoff = new Date(now.getTime() - LOGIN_FAILURE_WINDOW_MS);
  const stale = await db
    .select({ key: schema.loginAttempts.key, lockedUntil: schema.loginAttempts.lockedUntil })
    .from(schema.loginAttempts)
    .where(lt(schema.loginAttempts.firstFailedAt, cutoff))
    .limit(500);
  let removed = 0;
  for (const row of stale) {
    if (row.lockedUntil && row.lockedUntil.getTime() > now.getTime()) continue;
    await db.delete(schema.loginAttempts).where(eq(schema.loginAttempts.key, row.key));
    removed += 1;
  }
  return removed;
}
