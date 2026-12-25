import { and, asc, desc, eq, gte, like, lte, or } from "drizzle-orm";
import {
  leadAddNoteSchema,
  leadAssignSchema,
  leadExportSchema,
  leadFollowUpsSchema,
  leadGetSchema,
  leadListSchema,
  leadReplySchema,
  leadUpdateStatusSchema,
} from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { buildLeadReplyEmail } from "../../lib/email";
import { newId } from "../../lib/id";

type LeadFilters = {
  status?: "new" | "contacted" | "qualified" | "proposal" | "won" | "lost";
  minBudget?: number;
  maxBudget?: number;
  search?: string;
};

function filterConditions(input: LeadFilters) {
  const conditions = [];
  if (input.status) conditions.push(eq(schema.leads.status, input.status));
  if (input.minBudget !== undefined) {
    conditions.push(gte(schema.leads.budgetMax, input.minBudget));
  }
  if (input.maxBudget !== undefined) {
    conditions.push(lte(schema.leads.budgetMin, input.maxBudget));
  }
  if (input.search && input.search.length > 0) {
    const needle = `%${input.search}%`;
    conditions.push(
      or(
        like(schema.leads.name, needle),
        like(schema.leads.email, needle),
        like(schema.leads.company, needle),
      )!,
    );
  }
  return conditions;
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text =
    typeof value === "string"
      ? value
      : typeof value === "number" || typeof value === "boolean" || typeof value === "bigint"
        ? String(value)
        : (JSON.stringify(value) ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

const REPLY_RATE_WINDOW_MS = 60_000;
const REPLY_RATE_MAX = 10;
const replyRateBuckets = new Map<string, { count: number; resetAt: number }>();

function assertReplyRateLimit(actorId: string, nowMs = Date.now()): void {
  const bucket = replyRateBuckets.get(actorId);
  if (!bucket || bucket.resetAt <= nowMs) {
    replyRateBuckets.set(actorId, { count: 1, resetAt: nowMs + REPLY_RATE_WINDOW_MS });
    return;
  }
  bucket.count += 1;
  if (bucket.count > REPLY_RATE_MAX) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many replies. Try again later.",
    });
  }
}

export const adminLeadsRouter = router({
  list: permissionProcedure("leads.read")
    .input(leadListSchema)
    .query(async ({ ctx, input }) => {
      const where = filterConditions(input);
      const rows = await ctx.db
        .select({
          id: schema.leads.id,
          name: schema.leads.name,
          email: schema.leads.email,
          company: schema.leads.company,
          service: schema.leads.service,
          budgetMin: schema.leads.budgetMin,
          budgetMax: schema.leads.budgetMax,
          status: schema.leads.status,
          assignedToId: schema.leads.assignedToId,
          followUpAt: schema.leads.followUpAt,
          duplicateOfId: schema.leads.duplicateOfId,
          createdAt: schema.leads.createdAt,
        })
        .from(schema.leads)
        .where(where.length > 0 ? and(...where) : undefined)
        .orderBy(desc(schema.leads.createdAt))
        .limit(input.limit + 1)
        .offset(input.offset);

      const hasMore = rows.length > input.limit;
      const items = hasMore ? rows.slice(0, input.limit) : rows;
      return {
        items,
        nextOffset: hasMore ? input.offset + input.limit : null,
      };
    }),

  followUps: permissionProcedure("leads.read")
    .input(leadFollowUpsSchema)
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({
          id: schema.leads.id,
          name: schema.leads.name,
          email: schema.leads.email,
          status: schema.leads.status,
          assignedToId: schema.leads.assignedToId,
          followUpAt: schema.leads.followUpAt,
        })
        .from(schema.leads)
        .where(lte(schema.leads.followUpAt, new Date()))
        .orderBy(asc(schema.leads.followUpAt))
        .limit(input.limit + 1)
        .offset(input.offset);

      const hasMore = rows.length > input.limit;
      const items = hasMore ? rows.slice(0, input.limit) : rows;
      return { items, nextOffset: hasMore ? input.offset + input.limit : null };
    }),

  exportCsv: permissionProcedure("leads.read")
    .input(leadExportSchema)
    .query(async ({ ctx, input }) => {
      const where = filterConditions(input);
      const rows = await ctx.db
        .select({
          id: schema.leads.id,
          name: schema.leads.name,
          email: schema.leads.email,
          phone: schema.leads.phone,
          company: schema.leads.company,
          service: schema.leads.service,
          budgetMin: schema.leads.budgetMin,
          budgetMax: schema.leads.budgetMax,
          status: schema.leads.status,
          followUpAt: schema.leads.followUpAt,
          duplicateOfId: schema.leads.duplicateOfId,
          createdAt: schema.leads.createdAt,
        })
        .from(schema.leads)
        .where(where.length > 0 ? and(...where) : undefined)
        .orderBy(desc(schema.leads.createdAt))
        .limit(input.limit);

      const header = [
        "id",
        "name",
        "email",
        "phone",
        "company",
        "service",
        "budgetMin",
        "budgetMax",
        "status",
        "followUpAt",
        "duplicateOfId",
        "createdAt",
      ];
      const lines = [header.join(",")];
      for (const row of rows) {
        lines.push(
          [
            row.id,
            row.name,
            row.email,
            row.phone,
            row.company,
            row.service,
            row.budgetMin,
            row.budgetMax,
            row.status,
            row.followUpAt?.toISOString(),
            row.duplicateOfId,
            row.createdAt.toISOString(),
          ]
            .map(csvCell)
            .join(","),
        );
      }
      return { csv: lines.join("\r\n"), count: rows.length };
    }),

  get: permissionProcedure("leads.read")
    .input(leadGetSchema)
    .query(async ({ ctx, input }) => {
      const [lead] = await ctx.db
        .select({
          id: schema.leads.id,
          name: schema.leads.name,
          email: schema.leads.email,
          phone: schema.leads.phone,
          company: schema.leads.company,
          service: schema.leads.service,
          budgetMin: schema.leads.budgetMin,
          budgetMax: schema.leads.budgetMax,
          message: schema.leads.message,
          status: schema.leads.status,
          assignedToId: schema.leads.assignedToId,
          followUpAt: schema.leads.followUpAt,
          duplicateOfId: schema.leads.duplicateOfId,
          createdAt: schema.leads.createdAt,
          updatedAt: schema.leads.updatedAt,
        })
        .from(schema.leads)
        .where(eq(schema.leads.id, input.id))
        .limit(1);
      if (!lead) throw new TRPCError({ code: "NOT_FOUND" });

      const notes = await ctx.db
        .select()
        .from(schema.leadNotes)
        .where(eq(schema.leadNotes.leadId, input.id))
        .orderBy(desc(schema.leadNotes.createdAt))
        .limit(100);

      const emails = await ctx.db
        .select()
        .from(schema.leadEmails)
        .where(eq(schema.leadEmails.leadId, input.id))
        .orderBy(desc(schema.leadEmails.createdAt))
        .limit(100);

      return { lead, notes, emails };
    }),

  updateStatus: permissionProcedure("leads.write")
    .input(leadUpdateStatusSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select({ status: schema.leads.status })
        .from(schema.leads)
        .where(eq(schema.leads.id, input.id))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });

      await ctx.db
        .update(schema.leads)
        .set({ status: input.status, updatedAt: new Date() })
        .where(eq(schema.leads.id, input.id));

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "lead.update_status",
        entity: "lead",
        entityId: input.id,
        diff: { from: existing.status, to: input.status },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });

      return { ok: true as const };
    }),

  addNote: permissionProcedure("leads.write")
    .input(leadAddNoteSchema)
    .mutation(async ({ ctx, input }) => {
      const [lead] = await ctx.db
        .select({ id: schema.leads.id })
        .from(schema.leads)
        .where(eq(schema.leads.id, input.id))
        .limit(1);
      if (!lead) throw new TRPCError({ code: "NOT_FOUND" });

      const noteId = newId();
      const now = new Date();
      await ctx.db.insert(schema.leadNotes).values({
        id: noteId,
        leadId: input.id,
        authorId: ctx.user.id,
        body: input.body,
        createdAt: now,
      });

      if (input.followUpAt !== undefined) {
        await ctx.db
          .update(schema.leads)
          .set({ followUpAt: new Date(input.followUpAt * 1000), updatedAt: now })
          .where(eq(schema.leads.id, input.id));
      }

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "lead.add_note",
        entity: "lead",
        entityId: input.id,
        diff: {
          noteId,
          followUpAt: input.followUpAt ?? null,
        },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });

      return { ok: true as const, noteId };
    }),

  assign: permissionProcedure("leads.write")
    .input(leadAssignSchema)
    .mutation(async ({ ctx, input }) => {
      const [lead] = await ctx.db
        .select({ id: schema.leads.id })
        .from(schema.leads)
        .where(eq(schema.leads.id, input.id))
        .limit(1);
      if (!lead) throw new TRPCError({ code: "NOT_FOUND" });

      await ctx.db
        .update(schema.leads)
        .set({ assignedToId: input.assigneeId, updatedAt: new Date() })
        .where(eq(schema.leads.id, input.id));

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "lead.assign",
        entity: "lead",
        entityId: input.id,
        diff: { assignedToId: input.assigneeId },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });

      return { ok: true as const };
    }),

  reply: permissionProcedure("leads.write")
    .input(leadReplySchema)
    .mutation(async ({ ctx, input }) => {
      assertReplyRateLimit(ctx.user.id);
      const [lead] = await ctx.db
        .select({
          id: schema.leads.id,
          name: schema.leads.name,
          email: schema.leads.email,
        })
        .from(schema.leads)
        .where(eq(schema.leads.id, input.id))
        .limit(1);
      if (!lead) throw new TRPCError({ code: "NOT_FOUND" });

      if (/[\r\n]/.test(input.subject)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid subject" });
      }
      // Recipient is always the stored lead email; no client-controlled recipient.
      const message = buildLeadReplyEmail({
        leadName: lead.name,
        leadEmail: lead.email,
        subject: input.subject,
        body: input.body,
      });
      const emailId = newId();
      let status: "sent" | "failed" = "sent";
      let providerMessageId: string | null = null;
      try {
        const sent = await ctx.email.send(message);
        providerMessageId = sent.id;
      } catch {
        status = "failed";
        console.error("Lead reply email failed");
      }

      await ctx.db.insert(schema.leadEmails).values({
        id: emailId,
        leadId: input.id,
        toEmail: message.to,
        subject: message.subject,
        bodyText: message.text,
        bodyHtml: message.html ?? null,
        provider: ctx.email.name,
        providerMessageId,
        status,
        sentById: ctx.user.id,
        createdAt: new Date(),
      });

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "lead.reply",
        entity: "lead",
        entityId: input.id,
        diff: { emailId, subject: message.subject, status },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });

      if (status === "failed") {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Email send failed",
        });
      }
      return { ok: true as const, emailId };
    }),
});

export type AdminLeadsRouter = typeof adminLeadsRouter;
