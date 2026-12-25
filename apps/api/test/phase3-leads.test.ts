import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { appRouter } from "../src/routers";
import { schema } from "@company/db";
import { baseUser, makeCtx, makeTestDb } from "./helpers";

function seedLeads(db: ReturnType<typeof makeTestDb>["db"]) {
  const now = new Date();
  return [
    {
      id: "l1",
      name: "Old Lead",
      email: "old@example.com",
      phone: null,
      company: "Old Co",
      service: "Web",
      budgetMin: 1000,
      budgetMax: 2000,
      message: "Old",
      status: "new",
      assignedToId: null,
      followUpAt: new Date(now.getTime() - 60_000),
      duplicateOfId: null,
      ipHash: null,
      userAgent: null,
      createdAt: new Date(now.getTime() - 120_000),
      updatedAt: now,
    },
    {
      id: "l2",
      name: "=SUM(1)",
      email: "future@example.com",
      phone: null,
      company: null,
      service: null,
      budgetMin: 5000,
      budgetMax: 9000,
      message: "Future",
      status: "new",
      assignedToId: null,
      followUpAt: new Date(now.getTime() + 86_400_000),
      duplicateOfId: null,
      ipHash: null,
      userAgent: null,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function adminCaller(db: ReturnType<typeof makeTestDb>["db"], sent: string[]) {
  return appRouter.createCaller(
    makeCtx({
      db,
      session: { user: { ...baseUser, role: "admin" } },
      email: {
        name: "test",
        async send(input) {
          sent.push(input.to);
          return { id: "message-1" };
        },
      },
    }) as never,
  );
}

describe("Phase 3 leads", () => {
  test("reply sends email, logs it, escapes HTML, and audits", async () => {
    const { db } = makeTestDb();
    const [lead] = seedLeads(db);
    await db
      .insert(schema.user)
      .values({ ...baseUser, role: "admin", createdAt: new Date(), updatedAt: new Date() });
    await db.insert(schema.leads).values(lead!);
    const sent: string[] = [];
    const caller = adminCaller(db, sent);

    const result = await caller.admin.leads.reply({
      id: lead!.id,
      subject: "Hello there",
      body: "<script>alert(1)</script>",
    });
    expect(result.ok).toBe(true);
    expect(sent).toEqual(["old@example.com"]); // always stored lead email

    const [row] = await db
      .select()
      .from(schema.leadEmails)
      .where(eq(schema.leadEmails.id, result.emailId));
    expect(row?.status).toBe("sent");
    expect(row?.toEmail).toBe("old@example.com");
    expect(row?.subject).toBe("Hello there");
    expect(row?.bodyHtml).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(row?.providerMessageId).toBe("message-1");

    const [audit] = await db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, "lead.reply"));
    expect(audit?.entityId).toBe(lead!.id);
  });

  test("reply rejects header injection in subject", async () => {
    const { db } = makeTestDb();
    const [lead] = seedLeads(db);
    await db
      .insert(schema.user)
      .values({ ...baseUser, role: "admin", createdAt: new Date(), updatedAt: new Date() });
    await db.insert(schema.leads).values(lead!);
    const caller = adminCaller(db, []);
    await expect(
      caller.admin.leads.reply({
        id: lead!.id,
        subject: "Hi\r\nBcc: evil@example.com",
        body: "ok",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  test("reply is rate-limited per admin", async () => {
    const { db } = makeTestDb();
    const [lead] = seedLeads(db);
    const admin = {
      ...baseUser,
      id: "rate-admin",
      email: "rate@example.com",
      role: "admin" as const,
    };
    await db.insert(schema.user).values({ ...admin, createdAt: new Date(), updatedAt: new Date() });
    await db.insert(schema.leads).values(lead!);
    const caller = appRouter.createCaller(
      makeCtx({
        db,
        session: { user: admin },
        email: {
          name: "test",
          async send() {
            return { id: "m" };
          },
        },
      }) as never,
    );
    for (let i = 0; i < 10; i++) {
      await caller.admin.leads.reply({ id: lead!.id, subject: `Hi ${i}`, body: "ok" });
    }
    await expect(
      caller.admin.leads.reply({ id: lead!.id, subject: "Hi 11", body: "ok" }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  test("followUps lists only due leads", async () => {
    const { db } = makeTestDb();
    await db.insert(schema.leads).values(seedLeads(db));
    const caller = adminCaller(db, []);
    const result = await caller.admin.leads.followUps({ limit: 20, offset: 0 });
    expect(result.items.map((item) => item.id)).toEqual(["l1"]);
  });

  test("exportCsv applies filters, caps rows, and prevents CSV formulas", async () => {
    const { db } = makeTestDb();
    const rows = seedLeads(db);
    rows[0] = { ...rows[0]!, company: 'ACME, "Inc"', message: 'He said "hi"' };
    rows[1] = { ...rows[1]!, name: "+SUM(1)", email: "plus@example.com" };
    await db.insert(schema.leads).values(rows);
    const caller = adminCaller(db, []);

    const all = await caller.admin.leads.exportCsv({ limit: 1000 });
    expect(all.count).toBe(2);
    expect(all.csv).toContain('"\'+SUM(1)"'); // formula-injection prefixed
    expect(all.csv).toContain('"ACME, ""Inc"""'); // quotes/commas escaped

    const filtered = await caller.admin.leads.exportCsv({
      minBudget: 4000,
      limit: 1000,
    });
    expect(filtered.count).toBe(1);
    expect(filtered.csv).toContain("plus@example.com");
    expect(filtered.csv).not.toContain("old@example.com");

    await expect(caller.admin.leads.exportCsv({ limit: 1001 })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
