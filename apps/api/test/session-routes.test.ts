import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { schema } from "@company/db";
import { appRouter } from "../src/routers";
import { baseUser, makeCtx, makeTestDb } from "./helpers";

const otherUser = {
  ...baseUser,
  id: "u2",
  name: "Other",
  email: "other@example.com",
};

function seed() {
  const { sqlite, db } = makeTestDb();
  const now = new Date();
  db.insert(schema.user)
    .values([
      { ...baseUser, createdAt: now, updatedAt: now },
      { ...otherUser, createdAt: now, updatedAt: now },
    ])
    .run();
  db.insert(schema.session)
    .values([
      {
        id: "mine",
        userId: baseUser.id,
        token: "super-secret-current-token",
        expiresAt: new Date(now.getTime() + 60_000),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "mine-other-device",
        userId: baseUser.id,
        token: "super-secret-other-token",
        expiresAt: new Date(now.getTime() + 60_000),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "theirs",
        userId: otherUser.id,
        token: "other-user-token",
        expiresAt: new Date(now.getTime() + 60_000),
        createdAt: now,
        updatedAt: now,
      },
    ])
    .run();
  return { sqlite, db };
}

describe("me sessions", () => {
  test("me.sessions never returns the session token", async () => {
    const { db } = seed();
    const caller = appRouter.createCaller(
      makeCtx({ db, session: { user: baseUser }, sessionId: "mine" }) as never,
    );

    const rows = await caller.me.sessions();

    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain("super-secret-current-token");
    expect(JSON.stringify(rows)).not.toContain("super-secret-other-token");
    for (const row of rows) {
      expect(Object.keys(row)).not.toContain("token");
      expect(row.current).toBe(row.id === "mine");
    }
  });

  test("me.revokeSession cannot revoke another user's session", async () => {
    const { db } = seed();
    const caller = appRouter.createCaller(
      makeCtx({ db, session: { user: baseUser }, sessionId: "mine" }) as never,
    );

    await expect(caller.me.revokeSession({ sessionId: "theirs" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const remaining = db
      .select({ id: schema.session.id })
      .from(schema.session)
      .where(eq(schema.session.userId, otherUser.id))
      .all();
    expect(remaining.map((r) => r.id)).toEqual(["theirs"]);
  });

  test("me.revokeSession revokes only the caller's selected session", async () => {
    const { db } = seed();
    const caller = appRouter.createCaller(
      makeCtx({ db, session: { user: baseUser }, sessionId: "mine" }) as never,
    );

    await caller.me.revokeSession({ sessionId: "mine-other-device" });

    const remaining = db.select({ id: schema.session.id }).from(schema.session).all();
    expect(remaining.map((r) => r.id).sort()).toEqual(["mine", "theirs"]);

    const audit = db.select().from(schema.auditLogs).all();
    expect(audit).toHaveLength(1);
    expect(audit[0]?.action).toBe("session.revoke");
  });

  test("me.revokeOtherSessions keeps the current session", async () => {
    const { db } = seed();
    const caller = appRouter.createCaller(
      makeCtx({ db, session: { user: baseUser }, sessionId: "mine" }) as never,
    );

    await caller.me.revokeOtherSessions();

    const remaining = db.select({ id: schema.session.id }).from(schema.session).all();
    expect(remaining.map((r) => r.id).sort()).toEqual(["mine", "theirs"]);
  });
});
