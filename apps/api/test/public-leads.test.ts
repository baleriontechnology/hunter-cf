import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { appRouter } from "../src/routers";
import { schema } from "@company/db";
import { ADMIN_EMAILS_SETTING_KEY } from "../src/lib/email";
import { makeCtx, makeTestDb } from "./helpers";

describe("public.leads.submit", () => {
  test("stores a lead with a duplicate hint and notifies admins via waitUntil", async () => {
    const { db } = makeTestDb();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true }), { status: 200 });

    try {
      await db.insert(schema.settings).values({
        key: ADMIN_EMAILS_SETTING_KEY,
        value: JSON.stringify(["admin@example.com"]),
      });
      const earlier = new Date(Date.now() - 60_000);
      await db.insert(schema.leads).values({
        id: "old",
        name: "Earlier Lead",
        email: "lead@example.com",
        message: "Earlier message",
        status: "new",
        createdAt: earlier,
        updatedAt: earlier,
      });

      const sent: string[] = [];
      const pending: Promise<unknown>[] = [];
      const caller = appRouter.createCaller(
        makeCtx({
          db,
          email: {
            name: "test",
            async send(input) {
              sent.push(input.to);
              return { id: "message-1" };
            },
          },
          waitUntil: (promise) => void pending.push(promise),
        }) as never,
      );

      const result = await caller.public.leads.submit({
        name: "New Lead",
        email: "lead@example.com",
        message: "New message",
        turnstileToken: "test-token",
      });
      expect(result.ok).toBe(true);
      await Promise.all(pending);

      const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, result.id));
      expect(lead?.duplicateOfId).toBe("old");
      expect(sent).toEqual(["admin@example.com"]);

      const [counter] = await db
        .select()
        .from(schema.dailyStats)
        .where(eq(schema.dailyStats.path, "/contact"));
      expect(counter?.count).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
