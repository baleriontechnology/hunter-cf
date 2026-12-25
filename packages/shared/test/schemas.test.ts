import { describe, expect, test } from "bun:test";
import { ROLES, roleHasPermission, leadSubmitSchema, leadListSchema } from "../src/index";

describe("rbac", () => {
  test("staff only get own-tasks", () => {
    expect(roleHasPermission("staff", "tasks.own")).toBe(true);
    expect(roleHasPermission("staff", "leads.read")).toBe(false);
  });

  test("editor can write blog/portfolio but not leads", () => {
    expect(roleHasPermission("editor", "blog.write")).toBe(true);
    expect(roleHasPermission("editor", "portfolio.write")).toBe(true);
    expect(roleHasPermission("editor", "leads.read")).toBe(false);
  });

  test("only super_admin manages team/settings/audit", () => {
    for (const role of ROLES) {
      const expected = role === "super_admin";
      expect(roleHasPermission(role, "team.manage")).toBe(expected);
      expect(roleHasPermission(role, "audit.read")).toBe(expected);
    }
  });
});

describe("strict input", () => {
  const valid = {
    name: "Ada",
    email: "ada@example.com",
    message: "Hello there",
    turnstileToken: "token",
  };

  test("accepts valid lead", () => {
    expect(leadSubmitSchema.safeParse(valid).success).toBe(true);
  });

  test("rejects unknown fields", () => {
    const result = leadSubmitSchema.safeParse({ ...valid, admin: true });
    expect(result.success).toBe(false);
  });

  test("rejects invalid email", () => {
    expect(leadSubmitSchema.safeParse({ ...valid, email: "nope" }).success).toBe(false);
  });

  test("pagination defaults are applied", () => {
    const parsed = leadListSchema.parse({});
    expect(parsed.limit).toBe(20);
    expect(parsed.offset).toBe(0);
  });
});
