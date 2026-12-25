import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { portfolioUpsertSchema } from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";

const byIdSchema = z.strictObject({ id: z.string().min(1).max(64) });

export const adminPortfolioRouter = router({
  list: permissionProcedure("portfolio.write")
    .input(
      z.strictObject({
        limit: z.number().int().min(1).max(100).default(50),
        offset: z.number().int().min(0).max(100000).default(0),
      }),
    )
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select()
        .from(schema.portfolioItems)
        .orderBy(desc(schema.portfolioItems.updatedAt))
        .limit(input.limit + 1)
        .offset(input.offset);
      const hasMore = rows.length > input.limit;
      return {
        items: hasMore ? rows.slice(0, input.limit) : rows,
        nextOffset: hasMore ? input.offset + input.limit : null,
      };
    }),

  get: permissionProcedure("portfolio.write")
    .input(byIdSchema)
    .query(async ({ ctx, input }) => {
      const [item] = await ctx.db
        .select()
        .from(schema.portfolioItems)
        .where(eq(schema.portfolioItems.id, input.id))
        .limit(1);
      if (!item) throw new TRPCError({ code: "NOT_FOUND" });
      const images = await ctx.db
        .select()
        .from(schema.portfolioImages)
        .where(eq(schema.portfolioImages.portfolioItemId, input.id))
        .orderBy(schema.portfolioImages.sortOrder)
        .limit(50);
      return { item, images };
    }),

  upsert: permissionProcedure("portfolio.write")
    .input(portfolioUpsertSchema)
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      const { id, ...data } = input;
      try {
        if (id) {
          const [existing] = await ctx.db
            .select({ id: schema.portfolioItems.id })
            .from(schema.portfolioItems)
            .where(eq(schema.portfolioItems.id, id))
            .limit(1);
          if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
          await ctx.db
            .update(schema.portfolioItems)
            .set({ ...data, publishedAt: input.published ? now : null, updatedAt: now })
            .where(eq(schema.portfolioItems.id, id));
          await writeAudit(ctx.db, {
            actorId: ctx.user.id,
            action: "portfolio.update",
            entity: "portfolio_item",
            entityId: id,
            diff: { slug: data.slug, published: input.published, featured: input.featured },
            ipHash: await ctx.getIpHash(),
            userAgent: ctx.userAgent,
          });
          return { ok: true as const, id };
        }
        const newItemId = newId();
        await ctx.db.insert(schema.portfolioItems).values({
          id: newItemId,
          ...data,
          publishedAt: input.published ? now : null,
          createdAt: now,
          updatedAt: now,
        });
        await writeAudit(ctx.db, {
          actorId: ctx.user.id,
          action: "portfolio.create",
          entity: "portfolio_item",
          entityId: newItemId,
          diff: { slug: data.slug },
          ipHash: await ctx.getIpHash(),
          userAgent: ctx.userAgent,
        });
        return { ok: true as const, id: newItemId };
      } catch (e) {
        if (e instanceof TRPCError) throw e;
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.toLowerCase().includes("unique")) {
          throw new TRPCError({ code: "CONFLICT", message: "Slug already exists" });
        }
        throw e;
      }
    }),

  toggleFeatured: permissionProcedure("portfolio.write")
    .input(z.strictObject({ id: z.string().min(1).max(64), featured: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select({ id: schema.portfolioItems.id })
        .from(schema.portfolioItems)
        .where(eq(schema.portfolioItems.id, input.id))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
      await ctx.db
        .update(schema.portfolioItems)
        .set({ featured: input.featured, updatedAt: new Date() })
        .where(eq(schema.portfolioItems.id, input.id));
      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "portfolio.toggle_featured",
        entity: "portfolio_item",
        entityId: input.id,
        diff: { featured: input.featured },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const };
    }),

  remove: permissionProcedure("portfolio.write")
    .input(byIdSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select({
          id: schema.portfolioItems.id,
          slug: schema.portfolioItems.slug,
          coverImageId: schema.portfolioItems.coverImageId,
        })
        .from(schema.portfolioItems)
        .where(eq(schema.portfolioItems.id, input.id))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });

      // Collect referenced media ids (cover + gallery) before cascade removes portfolio_images rows.
      const gallery = await ctx.db
        .select({ mediaId: schema.portfolioImages.mediaId })
        .from(schema.portfolioImages)
        .where(eq(schema.portfolioImages.portfolioItemId, input.id))
        .limit(200);
      const mediaIds = [
        ...new Set(
          [existing.coverImageId, ...gallery.map((g) => g.mediaId)].filter((v): v is string => !!v),
        ),
      ];

      await ctx.db.delete(schema.portfolioItems).where(eq(schema.portfolioItems.id, input.id));

      // Media is orphaned (not deleted) so the record/audit trail remains; a later cleanup job can delete from Cloudinary.
      for (const mediaId of mediaIds) {
        await ctx.db
          .update(schema.media)
          .set({ orphaned: true })
          .where(eq(schema.media.id, mediaId));
      }

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "portfolio.delete",
        entity: "portfolio_item",
        entityId: input.id,
        diff: { slug: existing.slug, orphanedMediaIds: mediaIds },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const };
    }),
});

export type AdminPortfolioRouter = typeof adminPortfolioRouter;
