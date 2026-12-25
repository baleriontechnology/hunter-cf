import { and, desc, eq, gte } from "drizzle-orm";
import { leadSubmitSchema } from "@company/shared";
import { schema } from "@company/db";
import { publicProcedure, router } from "../../trpc";
import { TRPCError } from "../../trpc";
import { newId } from "../../lib/id";
import { verifyTurnstile } from "../../lib/turnstile";
import { notifyAdminsOfLead } from "../../lib/email";
import { upsertDailyStat, utcDateString } from "../../lib/analytics";

export const publicLeadsRouter = router({
  submit: publicProcedure.input(leadSubmitSchema).mutation(async ({ ctx, input }) => {
    // Honeypot: bots get a fake success, nothing is stored.
    if (input.honeypot && input.honeypot.length > 0) {
      return { ok: true as const };
    }

    const turnstile = await verifyTurnstile(ctx.env.TURNSTILE_SECRET, input.turnstileToken, ctx.ip);
    if (!turnstile.ok) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Verification failed",
      });
    }

    const now = new Date();
    const ipHash = await ctx.getIpHash();

    // Duplicate hint: same email within 30 days.
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const [duplicate] = await ctx.db
      .select({ id: schema.leads.id })
      .from(schema.leads)
      .where(and(eq(schema.leads.email, input.email), gte(schema.leads.createdAt, thirtyDaysAgo)))
      .orderBy(desc(schema.leads.createdAt))
      .limit(1);

    const id = newId();
    await ctx.db.insert(schema.leads).values({
      id,
      name: input.name,
      email: input.email,
      phone: input.phone ?? null,
      company: input.company ?? null,
      service: input.service ?? null,
      budgetMin: input.budgetMin ?? null,
      budgetMax: input.budgetMax ?? null,
      message: input.message,
      status: "new",
      source: "website",
      ipHash,
      userAgent: ctx.userAgent,
      duplicateOfId: duplicate?.id ?? null,
      createdAt: now,
      updatedAt: now,
    });

    // One counter upsert per submission (never one raw row per event).
    await upsertDailyStat(ctx.db, {
      date: utcDateString(now),
      path: "/contact",
      event: "lead_submit",
      now,
    });

    ctx.waitUntil(
      notifyAdminsOfLead(ctx.db, ctx.email, {
        name: input.name,
        email: input.email,
        phone: input.phone ?? null,
        company: input.company ?? null,
        service: input.service ?? null,
        budgetMin: input.budgetMin ?? null,
        budgetMax: input.budgetMax ?? null,
        message: input.message,
      }).catch(() => console.error("Lead notification failed")),
    );

    return { ok: true as const, id };
  }),
});
