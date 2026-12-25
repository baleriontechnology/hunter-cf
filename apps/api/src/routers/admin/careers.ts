import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { careerListSchema, careerUpsertSchema } from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, publicProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";

const byId = z.strictObject({ id: z.string().min(1).max(64) });
function safeArray(raw: string): string[] { try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; } }

export const adminCareersRouter = router({
  list: permissionProcedure("portfolio.write").input(careerListSchema).query(async ({ ctx, input }) => {
    const where = [];
    if (input.department) where.push(eq(schema.careers.department, input.department));
    if (input.employmentType) where.push(eq(schema.careers.employmentType, input.employmentType));
    if (input.isOpen !== undefined) where.push(eq(schema.careers.isOpen, input.isOpen));
    const rows = await ctx.db.select().from(schema.careers).where(where.length ? and(...where) : undefined)
      .orderBy(desc(schema.careers.createdAt)).limit(input.limit + 1).offset(input.offset);
    const hasMore = rows.length > input.limit;
    const items = (hasMore ? rows.slice(0, input.limit) : rows).map((r) => ({ ...r, requirements: safeArray(r.requirements) }));
    return { items, nextOffset: hasMore ? input.offset + input.limit : null };
  }),
  get: permissionProcedure("portfolio.write").input(byId).query(async ({ ctx, input }) => {
    const [item] = await ctx.db.select().from(schema.careers).where(eq(schema.careers.id, input.id)).limit(1);
    if (!item) throw new TRPCError({ code: "NOT_FOUND" });
    return { item: { ...item, requirements: safeArray(item.requirements) } };
  }),
  upsert: permissionProcedure("portfolio.write").input(careerUpsertSchema).mutation(async ({ ctx, input }) => {
    const now = new Date();
    const { id, ...data } = input;
    const values = { ...data, requirements: JSON.stringify(data.requirements ?? []), updatedAt: now };
    if (id) {
      const [ex] = await ctx.db.select({ id: schema.careers.id }).from(schema.careers).where(eq(schema.careers.id, id)).limit(1);
      if (!ex) throw new TRPCError({ code: "NOT_FOUND" });
      await ctx.db.update(schema.careers).set(values).where(eq(schema.careers.id, id));
      await audit(ctx, "careers.update", id, { roleTitle: data.roleTitle });
      return { ok: true as const, id };
    }
    const newItemId = newId();
    await ctx.db.insert(schema.careers).values({ id: newItemId, ...values, createdAt: now });
    await audit(ctx, "careers.create", newItemId, { roleTitle: data.roleTitle });
    return { ok: true as const, id: newItemId };
  }),
  remove: permissionProcedure("portfolio.write").input(byId).mutation(async ({ ctx, input }) => {
    const [ex] = await ctx.db.select({ id: schema.careers.id, roleTitle: schema.careers.roleTitle }).from(schema.careers).where(eq(schema.careers.id, input.id)).limit(1);
    if (!ex) throw new TRPCError({ code: "NOT_FOUND" });
    await ctx.db.delete(schema.careers).where(eq(schema.careers.id, input.id));
    await audit(ctx, "careers.delete", input.id, { roleTitle: ex.roleTitle });
    return { ok: true as const };
  }),
});

export const publicCareersRouter = router({
  list: publicProcedure.input(z.strictObject({ limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().min(0).max(100000).default(0), isOpen: z.boolean().optional() })).query(async ({ ctx, input }) => {
    const where = [];
    if (input.isOpen !== undefined) where.push(eq(schema.careers.isOpen, input.isOpen));
    const rows = await ctx.db.select().from(schema.careers).where(where.length ? and(...where) : undefined)
      .orderBy(desc(schema.careers.createdAt)).limit(input.limit + 1).offset(input.offset);
    const hasMore = rows.length > input.limit;
    const items = (hasMore ? rows.slice(0, input.limit) : rows).map((r) => ({ ...r, requirements: safeArray(r.requirements) }));
    return { items, nextOffset: hasMore ? input.offset + input.limit : null };
  }),
});

async function audit(ctx: any, action: string, entityId: string, diff: unknown) { await writeAudit(ctx.db, { actorId: ctx.user.id, action, entity: "career", entityId, diff, ipHash: await ctx.getIpHash(), userAgent: ctx.userAgent }); }
