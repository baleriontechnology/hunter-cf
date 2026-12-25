import { describe, expect, test } from "bun:test";
import {
  DEFAULT_ITERATIONS,
  parseHash,
  resolveIterations,
  verifyPassword,
  hashPassword,
} from "../src/lib/password";
import { randomToken } from "../src/lib/token";
import { hashIp, sha256Hex } from "../src/lib/crypto";

describe("password hashing", () => {
  test("hash then verify roundtrip", async () => {
    const hash = await hashPassword("correct horse battery staple", 10_000);
    expect(hash.startsWith("pbkdf2$10000$")).toBe(true);
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(await verifyPassword("wrong password", hash)).toBe(false);
  });

  test("rejects malformed hashes", async () => {
    expect(parseHash("not-a-hash")).toBeNull();
    expect(await verifyPassword("x", "pbkdf2$abc$bad$bad")).toBe(false);
  });

  test("resolveIterations clamps and defaults", () => {
    expect(resolveIterations(undefined)).toBe(DEFAULT_ITERATIONS);
    expect(resolveIterations("25000")).toBe(25_000);
    expect(resolveIterations("1")).toBe(10_000);
    expect(resolveIterations("999999999")).toBe(1_000_000);
  });
});

describe("tokens and ip hashing", () => {
  test("random token is url-safe and unique", () => {
    const a = randomToken(32);
    const b = randomToken(32);
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(a.length).toBeGreaterThanOrEqual(40);
  });

  test("ip hashing never returns the raw ip and is stable per salt", async () => {
    const h1 = await hashIp("salt", "203.0.113.7");
    const h2 = await hashIp("salt", "203.0.113.7");
    const h3 = await hashIp("other", "203.0.113.7");
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toContain("203.0.113.7");
    expect(await hashIp("salt", null)).toBeNull();
  });

  test("sha256 is deterministic hex", async () => {
    const v = await sha256Hex("hello");
    expect(v).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  });
});
