import { and, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { blogUpsertSchema } from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";

const byIdSchema = z.strictObject({ id: z.string().min(1).max(64) });

function readingTimeMinutes(content: string): number {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

async function upsertTags(db: any, names: string[]) {
  const out: { id: string; slug: string; name: string }[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
    if (!slug) continue;
    const [existing] = await db
      .select()
      .from(schema.tags)
      .where(eq(schema.tags.slug, slug))
      .limit(1);
    if (existing) {
      out.push(existing);
      continue;
    }
    const row = { id: newId(), slug, name: name.slice(0, 60), createdAt: new Date() };
    await db.insert(schema.tags).values(row);
    out.push(row);
  }
  return out;
}

export const adminBlogRouter = router({
  list: permissionProcedure("blog.write")
    .input(
      z.strictObject({
        limit: z.number().int().min(1).max(100).default(50),
        offset: z.number().int().min(0).max(100000).default(0),
        status: z.enum(["draft", "scheduled", "published"]).optional(),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const filters = [];
      if (input.status) filters.push(eq(schema.blogPosts.status, input.status));
      if (input.from) filters.push(gte(schema.blogPosts.createdAt, new Date(`${input.from}T00:00:00.000Z`)));
      if (input.to) filters.push(lte(schema.blogPosts.createdAt, new Date(`${input.to}T23:59:59.999Z`)));
      const where = filters.length ? and(...filters) : undefined;
      const rows = await ctx.db
        .select()
        .from(schema.blogPosts)
        .where(where)
        .orderBy(desc(schema.blogPosts.updatedAt))
        .limit(input.limit + 1)
        .offset(input.offset);
      const hasMore = rows.length > input.limit;
      return {
        items: hasMore ? rows.slice(0, input.limit) : rows,
        nextOffset: hasMore ? input.offset + input.limit : null,
      };
    }),

  get: permissionProcedure("blog.write")
    .input(byIdSchema)
    .query(async ({ ctx, input }) => {
      const [post] = await ctx.db
        .select()
        .from(schema.blogPosts)
        .where(eq(schema.blogPosts.id, input.id))
        .limit(1);
      if (!post) throw new TRPCError({ code: "NOT_FOUND" });
      const tagRows = await ctx.db
        .select({ id: schema.tags.id, slug: schema.tags.slug, name: schema.tags.name })
        .from(schema.postTags)
        .innerJoin(schema.tags, eq(schema.postTags.tagId, schema.tags.id))
        .where(eq(schema.postTags.postId, input.id))
        .limit(50);
      return { post, tags: tagRows };
    }),

  upsert: permissionProcedure("blog.write")
    .input(blogUpsertSchema)
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      const { id, tags, ...data } = input;
      if (data.status === "scheduled" && !data.scheduledAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "scheduledAt required for scheduled posts",
        });
      }
      const scheduledAt = data.scheduledAt ? new Date(data.scheduledAt * 1000) : null;
      if (data.status === "scheduled" && scheduledAt && scheduledAt.getTime() <= now.getTime()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "scheduledAt must be in the future" });
      }
      const publishedAt = data.status === "published" ? now : null;
      const values = {
        ...data,
        scheduledAt,
        publishedAt,
        readingTimeMinutes: readingTimeMinutes(data.content),
        authorId: ctx.user.id,
        updatedAt: now,
      };

      let postId = id;
      try {
        if (id) {
          const [existing] = await ctx.db
            .select({ id: schema.blogPosts.id, publishedAt: schema.blogPosts.publishedAt })
            .from(schema.blogPosts)
            .where(eq(schema.blogPosts.id, id))
            .limit(1);
          if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
          await ctx.db
            .update(schema.blogPosts)
            .set({
              ...values,
              publishedAt: data.status === "published" ? (existing.publishedAt ?? now) : null,
            })
            .where(eq(schema.blogPosts.id, id));
        } else {
          postId = newId();
          await ctx.db.insert(schema.blogPosts).values({ id: postId, ...values, createdAt: now });
        }
      } catch (e) {
        if (e instanceof TRPCError) throw e;
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.toLowerCase().includes("unique")) {
          throw new TRPCError({ code: "CONFLICT", message: "Slug already exists" });
        }
        throw e;
      }

      await ctx.db.delete(schema.postTags).where(eq(schema.postTags.postId, postId!));
      const tagRows = await upsertTags(ctx.db, tags);
      for (const tag of tagRows) {
        await ctx.db
          .insert(schema.postTags)
          .values({ postId: postId!, tagId: tag.id })
          .onConflictDoNothing();
      }

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: id ? "blog.update" : "blog.create",
        entity: "blog_post",
        entityId: postId,
        diff: { slug: data.slug, status: data.status, tags: tagRows.map((t) => t.slug) },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const, id: postId! };
    }),

  remove: permissionProcedure("blog.write")
    .input(byIdSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select({ id: schema.blogPosts.id, slug: schema.blogPosts.slug })
        .from(schema.blogPosts)
        .where(eq(schema.blogPosts.id, input.id))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
      await ctx.db.delete(schema.blogPosts).where(eq(schema.blogPosts.id, input.id));
      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "blog.delete",
        entity: "blog_post",
        entityId: input.id,
        diff: { slug: existing.slug },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const };
    }),
});

export type AdminBlogRouter = typeof adminBlogRouter;
