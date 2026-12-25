import { and, desc, eq, like, or } from "drizzle-orm";
import { z } from "zod";
import {
  caseStudyBySlugSchema,
  caseStudyListSchema,
  caseStudyUpsertSchema,
} from "@company/shared";
import type { CaseStudyMetric } from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, publicProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";

const byId = z.strictObject({ id: z.string().min(1).max(64) });

function safeMetrics(raw: string): CaseStudyMetric[] {
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const { label, value } = entry as Record<string, unknown>;
      return typeof label === "string" && typeof value === "string" ? [{ label, value }] : [];
    });
  } catch {
    return [];
  }
}

function withMetrics<T extends { metrics: string }>(row: T): Omit<T, "metrics"> & { metrics: CaseStudyMetric[] } {
  return { ...row, metrics: safeMetrics(row.metrics) };
}

async function assertTestimonial(ctx: any, testimonialRef: string | null | undefined) {
  if (!testimonialRef) return;
  const [testimonial] = await ctx.db
    .select({ id: schema.testimonials.id })
    .from(schema.testimonials)
    .where(eq(schema.testimonials.id, testimonialRef))
    .limit(1);
  if (!testimonial) throw new TRPCError({ code: "NOT_FOUND", message: "Testimonial not found" });
}

export const adminCaseStudiesRouter = router({
  list: permissionProcedure("portfolio.write").input(caseStudyListSchema).query(async ({ ctx, input }) => {
    const where = [];
    if (input.clientIndustry) where.push(eq(schema.caseStudies.clientIndustry, input.clientIndustry));
    if (input.search) {
      const q = `%${input.search.toLowerCase()}%`;
      where.push(or(like(schema.caseStudies.title, q), like(schema.caseStudies.clientIndustry, q)));
    }
    const rows = await ctx.db.select().from(schema.caseStudies).where(where.length ? and(...where) : undefined)
      .orderBy(desc(schema.caseStudies.createdAt)).limit(input.limit + 1).offset(input.offset);
    const hasMore = rows.length > input.limit;
    return {
      items: (hasMore ? rows.slice(0, input.limit) : rows).map(withMetrics),
      nextOffset: hasMore ? input.offset + input.limit : null,
    };
  }),
  get: permissionProcedure("portfolio.write").input(byId).query(async ({ ctx, input }) => {
    const [item] = await ctx.db.select().from(schema.caseStudies).where(eq(schema.caseStudies.id, input.id)).limit(1);
    if (!item) throw new TRPCError({ code: "NOT_FOUND" });
    return { item: withMetrics(item) };
  }),
  upsert: permissionProcedure("portfolio.write").input(caseStudyUpsertSchema).mutation(async ({ ctx, input }) => {
    const { id, ...data } = input;
    await assertTestimonial(ctx, data.testimonialRef);
    const values = {
      ...data,
      metrics: JSON.stringify(data.metrics ?? []),
      testimonialRef: data.testimonialRef ?? null,
    };
    try {
      if (id) {
        const [existing] = await ctx.db.select({ id: schema.caseStudies.id }).from(schema.caseStudies).where(eq(schema.caseStudies.id, id)).limit(1);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
        await ctx.db.update(schema.caseStudies).set(values).where(eq(schema.caseStudies.id, id));
        await audit(ctx, "case_studies.update", id, { slug: data.slug });
        return { ok: true as const, id };
      }
      const newItemId = newId();
      await ctx.db.insert(schema.caseStudies).values({
        id: newItemId,
        ...values,
        createdAt: new Date().toISOString(),
      });
      await audit(ctx, "case_studies.create", newItemId, { slug: data.slug });
      return { ok: true as const, id: newItemId };
    } catch (error) {
      return conflict(error);
    }
  }),
  remove: permissionProcedure("portfolio.write").input(byId).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db.select({ id: schema.caseStudies.id, title: schema.caseStudies.title }).from(schema.caseStudies).where(eq(schema.caseStudies.id, input.id)).limit(1);
    if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
    await ctx.db.delete(schema.caseStudies).where(eq(schema.caseStudies.id, input.id));
    await audit(ctx, "case_studies.delete", input.id, { title: existing.title });
    return { ok: true as const };
  }),
});

export const publicCaseStudiesRouter = router({
  list: publicProcedure.input(caseStudyListSchema).query(async ({ ctx, input }) => {
    const where = [];
    if (input.clientIndustry) where.push(eq(schema.caseStudies.clientIndustry, input.clientIndustry));
    if (input.search) {
      const q = `%${input.search.toLowerCase()}%`;
      where.push(or(like(schema.caseStudies.title, q), like(schema.caseStudies.clientIndustry, q)));
    }
    const rows = await ctx.db.select().from(schema.caseStudies).where(where.length ? and(...where) : undefined)
      .orderBy(desc(schema.caseStudies.createdAt)).limit(input.limit + 1).offset(input.offset);
    const hasMore = rows.length > input.limit;
    return {
      items: (hasMore ? rows.slice(0, input.limit) : rows).map(withMetrics),
      nextOffset: hasMore ? input.offset + input.limit : null,
    };
  }),
  bySlug: publicProcedure.input(caseStudyBySlugSchema).query(async ({ ctx, input }) => {
    const [item] = await ctx.db.select().from(schema.caseStudies).where(eq(schema.caseStudies.slug, input.slug)).limit(1);
    if (!item) throw new TRPCError({ code: "NOT_FOUND" });
    return { item: withMetrics(item) };
  }),
});

function conflict(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  const message = error instanceof Error ? error.message : String(error);
  if (message.toLowerCase().includes("unique")) throw new TRPCError({ code: "CONFLICT", message: "Slug already exists" });
  throw error;
}

async function audit(ctx: any, action: string, entityId: string, diff: unknown) {
  await writeAudit(ctx.db, {
    actorId: ctx.user.id,
    action,
    entity: "case_study",
    entityId,
    diff,
    ipHash: await ctx.getIpHash(),
    userAgent: ctx.userAgent,
  });
}
