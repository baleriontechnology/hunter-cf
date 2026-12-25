import { and, desc, eq, lte } from "drizzle-orm";
import { blogBySlugSchema, blogListSchema } from "@company/shared";
import { schema } from "@company/db";
import { publicProcedure, router, TRPCError } from "../../trpc";

export const publicBlogRouter = router({
  list: publicProcedure.input(blogListSchema).query(async ({ ctx, input }) => {
    const now = new Date();
    const conditions = [
      eq(schema.blogPosts.status, "published"),
      lte(schema.blogPosts.publishedAt, now),
    ];
    // tag filter
    let rows;
    if (input.tag) {
      const [tag] = await ctx.db
        .select({ id: schema.tags.id })
        .from(schema.tags)
        .where(eq(schema.tags.slug, input.tag))
        .limit(1);
      if (!tag) return { items: [], nextOffset: null };
      rows = await ctx.db
        .select({
          id: schema.blogPosts.id,
          slug: schema.blogPosts.slug,
          title: schema.blogPosts.title,
          excerpt: schema.blogPosts.excerpt,
          coverImageId: schema.blogPosts.coverImageId,
          publishedAt: schema.blogPosts.publishedAt,
          readingTimeMinutes: schema.blogPosts.readingTimeMinutes,
          seoTitle: schema.blogPosts.seoTitle,
          seoDescription: schema.blogPosts.seoDescription,
        })
        .from(schema.blogPosts)
        .innerJoin(schema.postTags, eq(schema.postTags.postId, schema.blogPosts.id))
        .where(and(...conditions, eq(schema.postTags.tagId, tag.id)))
        .orderBy(desc(schema.blogPosts.publishedAt))
        .limit(input.limit + 1)
        .offset(input.offset);
    } else {
      rows = await ctx.db
        .select({
          id: schema.blogPosts.id,
          slug: schema.blogPosts.slug,
          title: schema.blogPosts.title,
          excerpt: schema.blogPosts.excerpt,
          coverImageId: schema.blogPosts.coverImageId,
          publishedAt: schema.blogPosts.publishedAt,
          readingTimeMinutes: schema.blogPosts.readingTimeMinutes,
          seoTitle: schema.blogPosts.seoTitle,
          seoDescription: schema.blogPosts.seoDescription,
        })
        .from(schema.blogPosts)
        .where(and(...conditions))
        .orderBy(desc(schema.blogPosts.publishedAt))
        .limit(input.limit + 1)
        .offset(input.offset);
    }
    const hasMore = rows.length > input.limit;
    return {
      items: hasMore ? rows.slice(0, input.limit) : rows,
      nextOffset: hasMore ? input.offset + input.limit : null,
    };
  }),

  bySlug: publicProcedure.input(blogBySlugSchema).query(async ({ ctx, input }) => {
    const now = new Date();
    const [post] = await ctx.db
      .select()
      .from(schema.blogPosts)
      .where(
        and(
          eq(schema.blogPosts.slug, input.slug),
          eq(schema.blogPosts.status, "published"),
          lte(schema.blogPosts.publishedAt, now),
        ),
      )
      .limit(1);
    if (!post) throw new TRPCError({ code: "NOT_FOUND" });
    const tags = await ctx.db
      .select({ id: schema.tags.id, slug: schema.tags.slug, name: schema.tags.name })
      .from(schema.postTags)
      .innerJoin(schema.tags, eq(schema.postTags.tagId, schema.tags.id))
      .where(eq(schema.postTags.postId, post.id))
      .limit(50);
    // content is raw markdown; never rendered on Worker
    return { post, tags };
  }),
});

export type PublicBlogRouter = typeof publicBlogRouter;
