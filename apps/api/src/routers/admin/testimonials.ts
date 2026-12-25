import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { testimonialListSchema, testimonialUpsertSchema } from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, publicProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";

const byId = z.strictObject({ id: z.string().min(1).max(64) });

export const adminTestimonialsRouter = router({
  list: permissionProcedure("portfolio.write").input(testimonialListSchema).query(async ({ ctx, input }) => {
    const where = [];
    if (input.source) where.push(eq(schema.testimonials.source, input.source));
    if (input.featured !== undefined) where.push(eq(schema.testimonials.isFeatured, input.featured));
    const rows = await ctx.db.select().from(schema.testimonials).where(where.length ? and(...where) : undefined)
      .orderBy(desc(schema.testimonials.updatedAt)).limit(input.limit + 1).offset(input.offset);
    const hasMore = rows.length > input.limit;
    return { items: hasMore ? rows.slice(0, input.limit) : rows, nextOffset: hasMore ? input.offset + input.limit : null };
  }),
  get: permissionProcedure("portfolio.write").input(byId).query(async ({ ctx, input }) => {
    const [item] = await ctx.db.select().from(schema.testimonials).where(eq(schema.testimonials.id, input.id)).limit(1);
    if (!item) throw new TRPCError({ code: "NOT_FOUND" });
    return { item };
  }),
  upsert: permissionProcedure("portfolio.write").input(testimonialUpsertSchema).mutation(async ({ ctx, input }) => {
    const now = new Date();
    const { id, ...data } = input;
    if (id) {
      const [ex] = await ctx.db.select({ id: schema.testimonials.id }).from(schema.testimonials).where(eq(schema.testimonials.id, id)).limit(1);
      if (!ex) throw new TRPCError({ code: "NOT_FOUND" });
      await ctx.db.update(schema.testimonials).set({ ...data, avatarUrl: data.avatarUrl || "", updatedAt: now }).where(eq(schema.testimonials.id, id));
      await audit(ctx, "testimonials.update", id, { clientName: data.clientName });
      return { ok: true as const, id };
    }
    const newItemId = newId();
    await ctx.db.insert(schema.testimonials).values({ id: newItemId, ...data, avatarUrl: data.avatarUrl || "", createdAt: now, updatedAt: now });
    await audit(ctx, "testimonials.create", newItemId, { clientName: data.clientName });
    return { ok: true as const, id: newItemId };
  }),
  remove: permissionProcedure("portfolio.write").input(byId).mutation(async ({ ctx, input }) => {
    const [ex] = await ctx.db.select({ id: schema.testimonials.id, clientName: schema.testimonials.clientName }).from(schema.testimonials).where(eq(schema.testimonials.id, input.id)).limit(1);
    if (!ex) throw new TRPCError({ code: "NOT_FOUND" });
    await ctx.db.delete(schema.testimonials).where(eq(schema.testimonials.id, input.id));
    await audit(ctx, "testimonials.delete", input.id, { clientName: ex.clientName });
    return { ok: true as const };
  }),
});

export const publicTestimonialsRouter = router({
  list: publicProcedure.input(z.strictObject({ limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().min(0).max(100000).default(0), featured: z.boolean().optional() })).query(async ({ ctx, input }) => {
    const where = [];
    if (input.featured !== undefined) where.push(eq(schema.testimonials.isFeatured, input.featured));
    const rows = await ctx.db.select().from(schema.testimonials).where(where.length ? and(...where) : undefined)
      .orderBy(desc(schema.testimonials.isFeatured), desc(schema.testimonials.updatedAt)).limit(input.limit + 1).offset(input.offset);
    const hasMore = rows.length > input.limit;
    return { items: hasMore ? rows.slice(0, input.limit) : rows, nextOffset: hasMore ? input.offset + input.limit : null };
  }),
});

async function audit(ctx: any, action: string, entityId: string, diff: unknown) { await writeAudit(ctx.db, { actorId: ctx.user.id, action, entity: "testimonial", entityId, diff, ipHash: await ctx.getIpHash(), userAgent: ctx.userAgent }); }
