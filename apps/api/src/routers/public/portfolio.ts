import { and, desc, eq } from "drizzle-orm";
import { portfolioBySlugSchema, portfolioListSchema } from "@company/shared";
import { schema } from "@company/db";
import { publicProcedure, router, TRPCError } from "../../trpc";

export const publicPortfolioRouter = router({
  list: publicProcedure.input(portfolioListSchema).query(async ({ ctx, input }) => {
    const conditions = [eq(schema.portfolioItems.published, true)];
    if (input.featured !== undefined)
      conditions.push(eq(schema.portfolioItems.featured, input.featured));
    const rows = await ctx.db
      .select({
        id: schema.portfolioItems.id,
        slug: schema.portfolioItems.slug,
        title: schema.portfolioItems.title,
        summary: schema.portfolioItems.summary,
        techStack: schema.portfolioItems.techStack,
        coverImageId: schema.portfolioItems.coverImageId,
        featured: schema.portfolioItems.featured,
        publishedAt: schema.portfolioItems.publishedAt,
        sortOrder: schema.portfolioItems.sortOrder,
      })
      .from(schema.portfolioItems)
      .where(and(...conditions))
      .orderBy(
        desc(schema.portfolioItems.featured),
        desc(schema.portfolioItems.sortOrder),
        desc(schema.portfolioItems.publishedAt),
      )
      .limit(input.limit + 1)
      .offset(input.offset);
    const hasMore = rows.length > input.limit;
    return {
      items: hasMore ? rows.slice(0, input.limit) : rows,
      nextOffset: hasMore ? input.offset + input.limit : null,
    };
  }),

  bySlug: publicProcedure.input(portfolioBySlugSchema).query(async ({ ctx, input }) => {
    const [item] = await ctx.db
      .select()
      .from(schema.portfolioItems)
      .where(
        and(eq(schema.portfolioItems.slug, input.slug), eq(schema.portfolioItems.published, true)),
      )
      .limit(1);
    if (!item) throw new TRPCError({ code: "NOT_FOUND" });
    const images = await ctx.db
      .select()
      .from(schema.portfolioImages)
      .where(eq(schema.portfolioImages.portfolioItemId, item.id))
      .orderBy(schema.portfolioImages.sortOrder)
      .limit(50);
    return { item, images };
  }),
});

export type PublicPortfolioRouter = typeof publicPortfolioRouter;
