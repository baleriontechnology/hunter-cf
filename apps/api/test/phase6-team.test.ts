import { describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { appRouter } from "../src/routers";
import { baseUser, makeCtx, makeTestDb } from "./helpers";
import { schema } from "@company/db";
import { sha256Hex } from "../src/lib/crypto";

describe("Phase 6 team management", () => {
  test("super_admin can invite; non-super_admin cannot", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values([
      {
        ...baseUser,
        id: "sa1",
        email: "sa1@example.com",
        role: "super_admin",
        createdAt: now,
        updatedAt: now,
      },
      {
        ...baseUser,
        id: "admin1",
        email: "admin1@example.com",
        role: "admin",
        createdAt: now,
        updatedAt: now,
      },
      {
        ...baseUser,
        id: "editor1",
        email: "editor1@example.com",
        role: "editor",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "admin1", email: "admin1@example.com", role: "admin" },
        },
      }) as never,
    );
    await expect(
      admin.admin.team.invite({ name: "X", email: "x@example.com", role: "staff" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const editor = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "editor1", email: "editor1@example.com", role: "editor" },
        },
      }) as never,
    );
    await expect(
      editor.admin.team.updateRole({ userId: "admin1", role: "staff" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const sa = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "sa1", email: "sa1@example.com", role: "super_admin" },
        },
      }) as never,
    );
    const res = await sa.admin.team.invite({ name: "Ed", email: "ed@example.com", role: "editor" });
    expect(res.ok).toBe(true);
    expect(res.inviteUrl).toContain("/admin/accept-invite?token=");
    const [u] = await db.select().from(schema.user).where(eq(schema.user.email, "ed@example.com"));
    expect(u?.role).toBe("editor");
  });

  test("team.list returns no hashes, secrets, backup codes, or tokens", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values({
      ...baseUser,
      id: "sa1",
      email: "sa1@example.com",
      role: "super_admin",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(schema.twoFactor).values({
      id: "tf1",
      userId: "sa1",
      secret: "SUPER-SECRET-VALUE",
      backupCodes: '["abc123backup"]',
      verified: true,
      failedVerificationCount: 0,
    });
    const sa = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "sa1", email: "sa1@example.com", role: "super_admin" },
        },
      }) as never,
    );
    const out = await sa.admin.team.list();
    const serialized = JSON.stringify(out).toLowerCase();
    for (const needle of [
      "secret",
      "password",
      "token",
      "backup",
      "abc123backup",
      "super-secret-value",
    ]) {
      expect(serialized).not.toContain(needle);
    }
    expect(Object.keys(out.items[0]!).sort()).toEqual(
      ["banned", "createdAt", "email", "id", "name", "role", "twoFactorEnabled"].sort(),
    );
  });

  test("invite tokens are hashed, expire after 24h, and are single-use", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values({
      ...baseUser,
      id: "sa1",
      email: "sa1@example.com",
      role: "super_admin",
      createdAt: now,
      updatedAt: now,
    });
    const sa = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "sa1", email: "sa1@example.com", role: "super_admin" },
        },
      }) as never,
    );
    const invited = await sa.admin.team.invite({
      name: "Invitee",
      email: "invitee@example.com",
      role: "staff",
    });
    const token = new URL(invited.inviteUrl!).searchParams.get("token")!;
    const tokenHash = await sha256Hex(token);
    const rows = await db.select().from(schema.verification);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.identifier).toBe(`invite:${tokenHash}`);
    expect(rows[0]!.value).not.toContain(token);
    const ttl = invited.expiresAt * 1000 - now.getTime();
    expect(ttl).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000 - 5000);
    expect(ttl).toBeLessThanOrEqual(24 * 60 * 60 * 1000);

    const accepter = appRouter.createCaller(
      makeCtx({ db, env: { PBKDF2_ITERATIONS: "1000" } }) as never,
    );
    await expect(
      accepter.public.invites.accept({ token, password: "a-very-long-password" }),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      accepter.public.invites.accept({ token, password: "a-very-long-password" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    const expiredToken = "expired-invite-token-value";
    const expiredHash = await sha256Hex(expiredToken);
    await db.insert(schema.verification).values({
      id: "expired-invite",
      identifier: `invite:${expiredHash}`,
      value: JSON.stringify({
        userId: "sa1",
        email: "sa1@example.com",
        name: "Old",
        role: "staff",
      }),
      expiresAt: new Date(Date.now() - 1000),
      createdAt: new Date(Date.now() - 86400000),
      updatedAt: new Date(Date.now() - 86400000),
    });
    await expect(
      accepter.public.invites.accept({ token: expiredToken, password: "a-very-long-password" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(
      (
        await db
          .select()
          .from(schema.verification)
          .where(eq(schema.verification.id, "expired-invite"))
      ).length,
    ).toBe(0);
  });

  test("role change / disable / revoke sessions are super_admin only and audited", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values([
      {
        ...baseUser,
        id: "sa1",
        email: "sa1@example.com",
        role: "super_admin",
        createdAt: now,
        updatedAt: now,
      },
      {
        ...baseUser,
        id: "admin1",
        email: "admin1@example.com",
        role: "admin",
        createdAt: now,
        updatedAt: now,
      },
      {
        ...baseUser,
        id: "staff1",
        email: "staff1@example.com",
        role: "staff",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(schema.session).values({
      id: "s-staff",
      token: "t1",
      userId: "staff1",
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: now,
      updatedAt: now,
    });
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "admin1", email: "admin1@example.com", role: "admin" },
        },
      }) as never,
    );
    await expect(
      admin.admin.team.updateRole({ userId: "staff1", role: "editor" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      admin.admin.team.setEnabled({ userId: "staff1", enabled: false }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admin.admin.team.revokeSessions({ userId: "staff1" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    const sa = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "sa1", email: "sa1@example.com", role: "super_admin" },
        },
      }) as never,
    );
    await sa.admin.team.updateRole({ userId: "staff1", role: "editor" });
    await sa.admin.team.setEnabled({ userId: "staff1", enabled: false });
    expect(
      (await db.select().from(schema.session).where(eq(schema.session.userId, "staff1"))).length,
    ).toBe(0);
    await sa.admin.team.setEnabled({ userId: "staff1", enabled: true });
    await db.insert(schema.session).values({
      id: "s2",
      token: "t2",
      userId: "staff1",
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: now,
      updatedAt: now,
    });
    await sa.admin.team.revokeSessions({ userId: "staff1" });
    expect(
      (await db.select().from(schema.session).where(eq(schema.session.userId, "staff1"))).length,
    ).toBe(0);

    const actions = (await db.select().from(schema.auditLogs)).map((a) => a.action);
    expect(actions).toContain("team.role_change");
    expect(actions).toContain("team.disable");
    expect(actions).toContain("team.enable");
    expect(actions).toContain("team.revoke_sessions");
  });

  test("last-super-admin protection is atomic under concurrent mutations", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values([
      {
        ...baseUser,
        id: "sa1",
        email: "sa1@example.com",
        role: "super_admin",
        createdAt: now,
        updatedAt: now,
      },
      {
        ...baseUser,
        id: "sa2",
        email: "sa2@example.com",
        role: "super_admin",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    const sa = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "sa1", email: "sa1@example.com", role: "super_admin" },
        },
      }) as never,
    );
    const results = await Promise.allSettled([
      sa.admin.team.updateRole({ userId: "sa1", role: "admin" }),
      sa.admin.team.updateRole({ userId: "sa2", role: "admin" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    const active = await db
      .select()
      .from(schema.user)
      .where(and(eq(schema.user.role, "super_admin"), eq(schema.user.banned, false)));
    expect(active).toHaveLength(1);

    const last = makeTestDb();
    const now2 = new Date();
    await last.db.insert(schema.user).values({
      ...baseUser,
      id: "sa",
      email: "sa@example.com",
      role: "super_admin",
      createdAt: now2,
      updatedAt: now2,
    });
    const caller = appRouter.createCaller(
      makeCtx({
        db: last.db,
        session: { user: { ...baseUser, id: "sa", email: "sa@example.com", role: "super_admin" } },
      }) as never,
    );
    const lastResults = await Promise.allSettled([
      caller.admin.team.updateRole({ userId: "sa", role: "admin" }),
      caller.admin.team.setEnabled({ userId: "sa", enabled: false }),
    ]);
    expect(lastResults.every((r) => r.status === "rejected")).toBe(true);
    const [stillSa] = await last.db.select().from(schema.user).where(eq(schema.user.id, "sa"));
    expect(stillSa?.role).toBe("super_admin");
    expect(stillSa?.banned).toBe(false);
  });

  test("super_admin can reset another user's 2FA, revoking sessions and auditing it", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values([
      {
        ...baseUser,
        id: "sa1",
        email: "sa1@example.com",
        role: "super_admin",
        createdAt: now,
        updatedAt: now,
      },
      {
        ...baseUser,
        id: "staff1",
        email: "staff1@example.com",
        role: "staff",
        twoFactorEnabled: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(schema.twoFactor).values({
      id: "tf1",
      userId: "staff1",
      secret: "s",
      backupCodes: "[]",
      verified: true,
      failedVerificationCount: 0,
    });
    await db.insert(schema.session).values({
      id: "s1",
      token: "t1",
      userId: "staff1",
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: now,
      updatedAt: now,
    });

    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "sa1", email: "sa1@example.com", role: "super_admin" },
        },
      }) as never,
    );
    await expect(admin.admin.team.resetTwoFactor({ userId: "staff1" })).resolves.toMatchObject({
      ok: true,
    });
    expect(
      (await db.select().from(schema.twoFactor).where(eq(schema.twoFactor.userId, "staff1")))
        .length,
    ).toBe(0);
    expect(
      (await db.select().from(schema.session).where(eq(schema.session.userId, "staff1"))).length,
    ).toBe(0);
    const [updated] = await db.select().from(schema.user).where(eq(schema.user.id, "staff1"));
    expect(updated?.twoFactorEnabled).toBe(false);
    const actions = (await db.select().from(schema.auditLogs)).map((a) => a.action);
    expect(actions).toContain("team.reset_two_factor");
  });
});
