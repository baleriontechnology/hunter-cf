import { and, desc, eq, like } from "drizzle-orm";
import { z } from "zod";
import { serviceBySlugSchema, serviceListSchema, serviceUpsertSchema } from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, publicProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";

const byId = z.strictObject({ id: z.string().min(1).max(64) });

export const adminServicesRouter = router({
  list: permissionProcedure("portfolio.write").input(serviceListSchema).query(async ({ ctx, input }) => {
    const where = [];
    if (input.active !== undefined) where.push(eq(schema.services.isActive, input.active));
    if (input.search) {
      const q = `%${input.search.toLowerCase()}%`;
      where.push(like(schema.services.title, q));
    }
    const rows = await ctx.db.select().from(schema.services).where(where.length ? and(...where) : undefined)
      .orderBy(desc(schema.services.updatedAt)).limit(input.limit + 1).offset(input.offset);
    const hasMore = rows.length > input.limit;
    const items = (hasMore ? rows.slice(0, input.limit) : rows).map((r) => ({ ...r, deliverables: safeArray(r.deliverables) }));
    return { items, nextOffset: hasMore ? input.offset + input.limit : null };
  }),
  get: permissionProcedure("portfolio.write").input(byId).query(async ({ ctx, input }) => {
    const [item] = await ctx.db.select().from(schema.services).where(eq(schema.services.id, input.id)).limit(1);
    if (!item) throw new TRPCError({ code: "NOT_FOUND" });
    return { item: { ...item, deliverables: safeArray(item.deliverables) } };
  }),
  upsert: permissionProcedure("portfolio.write").input(serviceUpsertSchema).mutation(async ({ ctx, input }) => {
    const now = new Date();
    const { id, ...data } = input;
    const values = { ...data, deliverables: JSON.stringify(data.deliverables ?? []), updatedAt: now };
    try {
      if (id) {
        const [ex] = await ctx.db.select({ id: schema.services.id }).from(schema.services).where(eq(schema.services.id, id)).limit(1);
        if (!ex) throw new TRPCError({ code: "NOT_FOUND" });
        await ctx.db.update(schema.services).set(values).where(eq(schema.services.id, id));
        await audit(ctx, "services.update", id, { slug: data.slug });
        return { ok: true as const, id };
      }
      const newItemId = newId();
      await ctx.db.insert(schema.services).values({ id: newItemId, ...values, createdAt: now });
      await audit(ctx, "services.create", newItemId, { slug: data.slug });
      return { ok: true as const, id: newItemId };
    } catch (e) { return conflict(e); }
  }),
  remove: permissionProcedure("portfolio.write").input(byId).mutation(async ({ ctx, input }) => {
    const [ex] = await ctx.db.select({ id: schema.services.id, slug: schema.services.slug }).from(schema.services).where(eq(schema.services.id, input.id)).limit(1);
    if (!ex) throw new TRPCError({ code: "NOT_FOUND" });
    await ctx.db.delete(schema.services).where(eq(schema.services.id, input.id));
    await audit(ctx, "services.delete", input.id, { slug: ex.slug });
    return { ok: true as const };
  }),
});

export const publicServicesRouter = router({
  list: publicProcedure.input(z.strictObject({ limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().min(0).max(100000).default(0) })).query(async ({ ctx, input }) => {
    const rows = await ctx.db.select().from(schema.services).where(eq(schema.services.isActive, true))
      .orderBy(desc(schema.services.updatedAt)).limit(input.limit + 1).offset(input.offset);
    const hasMore = rows.length > input.limit;
    const items = (hasMore ? rows.slice(0, input.limit) : rows).map((r) => ({ ...r, deliverables: safeArray(r.deliverables) }));
    return { items, nextOffset: hasMore ? input.offset + input.limit : null };
  }),
  bySlug: publicProcedure.input(serviceBySlugSchema).query(async ({ ctx, input }) => {
    const [item] = await ctx.db.select().from(schema.services).where(and(eq(schema.services.slug, input.slug), eq(schema.services.isActive, true))).limit(1);
    if (!item) throw new TRPCError({ code: "NOT_FOUND" });
    return { item: { ...item, deliverables: safeArray(item.deliverables) } };
  }),
});

function safeArray(raw: string): string[] { try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; } }
async function audit(ctx: any, action: string, entityId: string, diff: unknown) { await writeAudit(ctx.db, { actorId: ctx.user.id, action, entity: "service", entityId, diff, ipHash: await ctx.getIpHash(), userAgent: ctx.userAgent }); }
function conflict(e: unknown): never { if (e instanceof TRPCError) throw e; const msg = e instanceof Error ? e.message : String(e); if (msg.toLowerCase().includes("unique")) throw new TRPCError({ code: "CONFLICT", message: "Slug already exists" }); throw e; }
