import { fromBase64, timingSafeEqual, toBase64 } from "./crypto";

/**
 * PBKDF2 (Web Crypto) password hashing.
 *
 * Workers Free CPU is ~10 ms/request. 100k PBKDF2-SHA256 iterations are the
 * PLAN default, but this MUST be measured on the real free plan (Phase 1).
 * If it exceeds the budget, lower `DEFAULT_ITERATIONS` or adopt a TOTP-first
 * login. Report the measured numbers to the owner before changing the stack.
 */
export const DEFAULT_ITERATIONS = 100_000;
const KEY_BITS = 256;
const SALT_BYTES = 16;
const encoder = new TextEncoder();

/** Parse an optional PBKDF2_ITERATIONS var, clamped to a safe range. */
export function resolveIterations(value?: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return DEFAULT_ITERATIONS;
  return Math.min(1_000_000, Math.max(10_000, parsed));
}

export interface ParsedHash {
  iterations: number;
  salt: Uint8Array;
  hash: Uint8Array;
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: new Uint8Array(salt).buffer as ArrayBuffer,
      iterations,
      hash: "SHA-256",
    },
    key,
    KEY_BITS,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(
  password: string,
  iterations: number = DEFAULT_ITERATIONS,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, iterations);
  return `pbkdf2$${iterations}$${toBase64(salt)}$${toBase64(hash)}`;
}

export function parseHash(stored: string): ParsedHash | null {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return null;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1) return null;
  try {
    return {
      iterations,
      salt: fromBase64(parts[2]!),
      hash: fromBase64(parts[3]!),
    };
  } catch {
    return null;
  }
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseHash(stored);
  if (!parsed) return false;
  const candidate = await derive(password, parsed.salt, parsed.iterations);
  return timingSafeEqual(candidate, parsed.hash);
}
