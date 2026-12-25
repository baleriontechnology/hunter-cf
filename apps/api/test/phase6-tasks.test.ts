import { describe, expect, test } from "bun:test";
import { appRouter } from "../src/routers";
import { baseUser, makeCtx, makeTestDb } from "./helpers";
import { schema } from "@company/db";
import { eq } from "drizzle-orm";

describe("Phase 6 tasks", () => {
  test("admin/super_admin manage all; editor and staff see only assigned tasks", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values([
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
      {
        ...baseUser,
        id: "staff1",
        email: "staff1@example.com",
        role: "staff",
        createdAt: now,
        updatedAt: now,
      },
      {
        ...baseUser,
        id: "staff2",
        email: "staff2@example.com",
        role: "staff",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(schema.leads).values({
      id: "lead1",
      name: "Lead One",
      email: "lead@example.com",
      phone: "555-1000",
      company: "Lead Co",
      message: "m",
      status: "new",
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
    const t1 = await admin.admin.tasks.upsert({
      title: "Task 1",
      status: "todo",
      priority: "high",
      leadId: "lead1",
      assigneeIds: ["staff1"],
    });
    const t2 = await admin.admin.tasks.upsert({
      title: "Task 2",
      status: "todo",
      priority: "low",
      assigneeIds: ["staff2"],
    });

    const editor = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "editor1", email: "editor1@example.com", role: "editor" },
        },
      }) as never,
    );
    await expect(
      editor.admin.tasks.upsert({
        title: "Editor own",
        status: "todo",
        priority: "medium",
        assigneeIds: ["editor1"],
      }),
    ).resolves.toMatchObject({ ok: true });
    const editorList = await editor.admin.tasks.list({ limit: 50, offset: 0 });
    expect(editorList.items.every((t: any) => t.id !== t1.id && t.id !== t2.id)).toBe(true);
    expect(editorList.items).toHaveLength(1);

    const staff1 = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "staff1", email: "staff1@example.com", role: "staff" },
        },
      }) as never,
    );
    const list1 = await staff1.admin.tasks.list({ limit: 50, offset: 0 });
    expect(list1.items.map((t: any) => t.id)).toEqual([t1.id]);
    await expect(staff1.admin.tasks.get({ id: t2.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(staff1.admin.tasks.remove({ id: t2.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    const adminList = await admin.admin.tasks.list({ limit: 50, offset: 0 });
    expect(adminList.items.length).toBe(3);

    const actions = (await db.select().from(schema.auditLogs)).map((a) => a.action);
    expect(actions).toContain("task.create");
  });

  test("staff can only update status; editors can full-update assigned tasks", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values([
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
      {
        ...baseUser,
        id: "staff1",
        email: "staff1@example.com",
        role: "staff",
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
    const t1 = await admin.admin.tasks.upsert({
      title: "Task",
      status: "todo",
      priority: "medium",
      assigneeIds: ["staff1", "editor1"],
    });

    const staff = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "staff1", email: "staff1@example.com", role: "staff" },
        },
      }) as never,
    );
    await expect(
      staff.admin.tasks.upsert({ id: t1.id, status: "in_progress" }),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      staff.admin.tasks.upsert({
        id: t1.id,
        title: "Nope",
        status: "done",
        priority: "low",
        assigneeIds: ["staff1"],
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      staff.admin.tasks.upsert({
        title: "Cannot create",
        status: "todo",
        priority: "medium",
        assigneeIds: ["staff1"],
      }),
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
      editor.admin.tasks.upsert({
        id: t1.id,
        title: "Editor title",
        status: "done",
        priority: "high",
        assigneeIds: ["editor1"],
      }),
    ).resolves.toMatchObject({ ok: true });
    const got = await editor.admin.tasks.get({ id: t1.id });
    expect(got.task.title).toBe("Editor title");
  });

  test("assignees must exist and be enabled; unknown lead rejected", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values([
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
        id: "disabled",
        email: "disabled@example.com",
        role: "staff",
        banned: true,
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
      admin.admin.tasks.upsert({
        title: "T",
        status: "todo",
        priority: "medium",
        leadId: "missing",
        assigneeIds: [],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      admin.admin.tasks.upsert({
        title: "T",
        status: "todo",
        priority: "medium",
        assigneeIds: ["missing-user"],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      admin.admin.tasks.upsert({
        title: "T",
        status: "todo",
        priority: "medium",
        assigneeIds: ["disabled"],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  test("lead contact details are only exposed with leads.read", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values([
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
      {
        ...baseUser,
        id: "staff1",
        email: "staff1@example.com",
        role: "staff",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(schema.leads).values({
      id: "lead1",
      name: "Secret Lead",
      email: "private@example.com",
      phone: "555-9999",
      company: "Private Co",
      message: "m",
      status: "new",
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
    const task = await admin.admin.tasks.upsert({
      title: "Private task",
      status: "todo",
      priority: "medium",
      leadId: "lead1",
      assigneeIds: ["editor1", "staff1"],
    });

    const editor = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "editor1", email: "editor1@example.com", role: "editor" },
        },
      }) as never,
    );
    const editorGot = await editor.admin.tasks.get({ id: task.id });
    const editorJson = JSON.stringify(editorGot);
    for (const needle of ["private@example.com", "555-9999", "Private Co"])
      expect(editorJson).not.toContain(needle);
    expect(editorGot.task.lead).toBeNull();

    const staff = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "staff1", email: "staff1@example.com", role: "staff" },
        },
      }) as never,
    );
    const staffList = JSON.stringify(await staff.admin.tasks.list({ limit: 20, offset: 0 }));
    for (const needle of ["private@example.com", "555-9999", "Private Co"])
      expect(staffList).not.toContain(needle);

    const adminGot = await admin.admin.tasks.get({ id: task.id });
    expect(adminGot.task.lead.email).toBe("private@example.com");
  });

  test("permission rules on task routes", async () => {
    const { db } = makeTestDb();
    const anon = appRouter.createCaller(makeCtx({ db, session: null }) as never);
    await expect(anon.admin.tasks.list({ limit: 20, offset: 0 })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
