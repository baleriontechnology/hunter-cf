import { describe, expect, test } from "bun:test";
import { and, eq, lte } from "drizzle-orm";
import { blogUpsertSchema } from "@company/shared";
import { appRouter } from "../src/routers";
import { baseUser, makeCtx, makeTestDb } from "./helpers";
import { schema } from "@company/db";
import { buildRssXml, buildSitemapXml } from "../src/lib/feeds";

describe("Phase 5 blog", () => {
  test("draft/scheduled never public; bySlug 404 for unpublished; publish flow returns raw markdown", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db
      .insert(schema.user)
      .values({ ...baseUser, id: "adminb", role: "admin", createdAt: now, updatedAt: now });
    const admin = appRouter.createCaller(
      makeCtx({ db, session: { user: { ...baseUser, id: "adminb", role: "admin" } } }) as never,
    );
    const pub = appRouter.createCaller(makeCtx({ db }) as never);

    const draft = await admin.admin.blog.upsert({
      slug: "draft-post",
      title: "Draft",
      content: "# Hi",
      status: "draft",
      tags: ["News"],
    });
    expect((await pub.public.blog.list({ limit: 20, offset: 0 })).items.length).toBe(0);
    await expect(pub.public.blog.bySlug({ slug: "draft-post" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const future = Math.floor(Date.now() / 1000) + 3600;
    await admin.admin.blog.upsert({
      slug: "sched-post",
      title: "Sched",
      content: "Body",
      status: "scheduled",
      scheduledAt: future,
      tags: ["Ops"],
    });
    expect((await pub.public.blog.list({ limit: 20, offset: 0 })).items.length).toBe(0);
    await expect(pub.public.blog.bySlug({ slug: "sched-post" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await admin.admin.blog.upsert({
      id: draft.id,
      slug: "draft-post",
      title: "Draft",
      content: "# Hello\n\nThis is *markdown*.",
      status: "published",
      tags: ["News"],
    });
    const detail = await pub.public.blog.bySlug({ slug: "draft-post" });
    expect(detail.post.content).toContain("*markdown*"); // raw markdown, not rendered
  });

  test("scheduled post publishes only after cron publish logic", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values({
      ...baseUser,
      id: "adminc",
      email: "adminc@example.com",
      role: "admin",
      createdAt: now,
      updatedAt: now,
    });
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "adminc", email: "adminc@example.com", role: "admin" },
        },
      }) as never,
    );
    const future = Math.floor(Date.now() / 1000) + 3600;
    const created = await admin.admin.blog.upsert({
      slug: "sched",
      title: "Sched",
      content: "Body",
      status: "scheduled",
      scheduledAt: future,
      tags: [],
    });
    // make it due (simulates time passing before cron)
    await db
      .update(schema.blogPosts)
      .set({ scheduledAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.blogPosts.id, created.id));
    const pub = appRouter.createCaller(makeCtx({ db }) as never);
    expect((await pub.public.blog.list({ limit: 20, offset: 0 })).items.length).toBe(0);
    const due = new Date();
    await db
      .update(schema.blogPosts)
      .set({ status: "published", publishedAt: due, updatedAt: due })
      .where(and(eq(schema.blogPosts.status, "scheduled"), lte(schema.blogPosts.scheduledAt, due)));
    expect((await pub.public.blog.list({ limit: 20, offset: 0 })).items[0]?.slug).toBe("sched");
  });

  test("rejects past scheduled date, slug uniqueness, invalid canonicalUrl, size limits", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values({
      ...baseUser,
      id: "admind",
      email: "admind@example.com",
      role: "admin",
      createdAt: now,
      updatedAt: now,
    });
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "admind", email: "admind@example.com", role: "admin" },
        },
      }) as never,
    );
    const past = Math.floor(Date.now() / 1000) - 60;
    await expect(
      admin.admin.blog.upsert({
        slug: "late",
        title: "Late",
        content: "Body",
        status: "scheduled",
        scheduledAt: past,
        tags: [],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    await admin.admin.blog.upsert({
      slug: "unique-post",
      title: "One",
      content: "Body",
      status: "draft",
      tags: [],
    });
    await expect(
      admin.admin.blog.upsert({
        slug: "unique-post",
        title: "Two",
        content: "Body",
        status: "draft",
        tags: [],
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    expect(() =>
      blogUpsertSchema.parse({
        slug: "ok",
        title: "T",
        content: "C",
        status: "draft",
        tags: [],
        canonicalUrl: "javascript:alert(1)",
      }),
    ).toThrow();
    expect(() =>
      blogUpsertSchema.parse({
        slug: "ok",
        title: "T",
        content: "C",
        status: "draft",
        tags: [],
        canonicalUrl: "https://example.com/post",
      }),
    ).not.toThrow();
    expect(() =>
      blogUpsertSchema.parse({
        slug: "ok",
        title: "T",
        content: "C",
        status: "draft",
        tags: [],
        canonicalUrl: "http://example.com/post",
      }),
    ).not.toThrow();

    expect(() =>
      blogUpsertSchema.parse({
        slug: "ok",
        title: "T",
        content: "a".repeat(200_001),
        status: "draft",
        tags: [],
      }),
    ).toThrow();
    expect(() =>
      blogUpsertSchema.parse({
        slug: "ok",
        title: "T",
        content: "ok",
        status: "draft",
        tags: Array(31).fill("t"),
      }),
    ).toThrow();
    expect(() =>
      blogUpsertSchema.parse({
        slug: "ok",
        title: "T",
        content: "ok",
        status: "draft",
        tags: ["a".repeat(61)],
      }),
    ).toThrow();
  });

  test("delete cleans tag links and feeds return only published/capped/escaped", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values({
      ...baseUser,
      id: "admine",
      email: "admine@example.com",
      role: "admin",
      createdAt: now,
      updatedAt: now,
    });
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "admine", email: "admine@example.com", role: "admin" },
        },
      }) as never,
    );
    const created = await admin.admin.blog.upsert({
      slug: "delete-me",
      title: "Delete <Me>",
      content: "Body",
      status: "published",
      tags: ["TagA", "TagB"],
    });
    const linksBefore = await db
      .select()
      .from(schema.postTags)
      .where(eq(schema.postTags.postId, created.id));
    expect(linksBefore.length).toBe(2);

    const sitemap = await buildSitemapXml(db as never, "https://example.com");
    expect(sitemap).toContain("/blog/delete-me");
    const rss = await buildRssXml(db as never, "https://example.com");
    expect(rss).toContain("Delete &lt;Me&gt;");
    expect(rss).not.toContain("Delete <Me>");

    await admin.admin.blog.remove({ id: created.id });
    const linksAfter = await db
      .select()
      .from(schema.postTags)
      .where(eq(schema.postTags.postId, created.id));
    expect(linksAfter.length).toBe(0);
    const post = await db
      .select()
      .from(schema.blogPosts)
      .where(eq(schema.blogPosts.id, created.id));
    expect(post.length).toBe(0);
  });
});
