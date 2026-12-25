import { describe, expect, test } from "bun:test";
import { appRouter } from "../src/routers";

type Role = "super_admin" | "admin" | "editor" | "staff";

function makeCtx(opts: {
  session?: {
    user: {
      id: string;
      name: string;
      email: string;
      role: Role;
      banned: boolean;
      twoFactorEnabled: boolean;
    };
  } | null;
}) {
  return {
    env: {
      ENVIRONMENT: "staging",
      WEB_ORIGIN: "http://localhost:8787",
      API_URL: "http://localhost:8787",
      BETTER_AUTH_SECRET: "x",
      TURNSTILE_SECRET: "x",
      IP_HASH_SALT: "x",
    },
    db: {} as never,
    auth: {} as never,
    request: new Request("http://localhost:8787/trpc"),
    ip: null,
    userAgent: "bun-test",
    getSession: async () =>
      opts.session ? { user: opts.session.user, session: { id: "sess" } } : null,
    getIpHash: async () => null,
  };
}

const baseUser = {
  id: "u1",
  name: "Tester",
  email: "t@example.com",
  role: "staff" as Role,
  banned: false,
  twoFactorEnabled: true,
};

describe("protectedProcedure", () => {
  test("rejects anonymous callers", async () => {
    const caller = appRouter.createCaller(makeCtx({ session: null }) as never);
    await expect(caller.me.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  test("rejects disabled (banned) users", async () => {
    const caller = appRouter.createCaller(
      makeCtx({ session: { user: { ...baseUser, banned: true } } }) as never,
    );
    await expect(caller.me.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  test("requires 2FA enrollment", async () => {
    const caller = appRouter.createCaller(
      makeCtx({
        session: { user: { ...baseUser, twoFactorEnabled: false } },
      }) as never,
    );
    await expect(caller.me.me()).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "2FA_REQUIRED",
    });
  });

  test("returns user and permissions for an enrolled super admin", async () => {
    const caller = appRouter.createCaller(
      makeCtx({
        session: { user: { ...baseUser, role: "super_admin" } },
      }) as never,
    );
    const result = await caller.me.me();
    expect(result.user.role).toBe("super_admin");
    expect(result.permissions).toContain("team.manage");
  });
});

describe("permissionProcedure", () => {
  test("denies an editor from reading leads", async () => {
    const caller = appRouter.createCaller(
      makeCtx({ session: { user: { ...baseUser, role: "editor" } } }) as never,
    );
    await expect(caller.admin.leads.list({ limit: 20, offset: 0 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  test("denies a staff member from inviting users", async () => {
    const caller = appRouter.createCaller(
      makeCtx({ session: { user: { ...baseUser, role: "staff" } } }) as never,
    );
    await expect(
      caller.admin.team.invite({
        name: "New Person",
        email: "new@example.com",
        role: "staff",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("strict input", () => {
  test("rejects unknown fields before the handler runs", async () => {
    const caller = appRouter.createCaller(
      makeCtx({
        session: { user: { ...baseUser, role: "super_admin" } },
      }) as never,
    );
    await expect(
      caller.admin.team.invite({
        name: "New Person",
        email: "new@example.com",
        role: "staff",
        isAdmin: true,
      } as never),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
