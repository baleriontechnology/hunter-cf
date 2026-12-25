import { describe, expect, test } from "bun:test";
import { shouldRunDailyCleanup } from "../src/index";

describe("scheduled maintenance gating", () => {
  test("runs daily cleanup only in 03:00 UTC window", () => {
    expect(shouldRunDailyCleanup(new Date("2026-01-01T03:00:00Z"))).toBe(true);
    expect(shouldRunDailyCleanup(new Date("2026-01-01T03:09:59Z"))).toBe(true);
    expect(shouldRunDailyCleanup(new Date("2026-01-01T03:10:00Z"))).toBe(false);
    expect(shouldRunDailyCleanup(new Date("2026-01-01T15:00:00Z"))).toBe(false);
  });
});
