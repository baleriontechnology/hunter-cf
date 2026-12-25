import { describe, expect, test } from "bun:test";
import { appRouter } from "../src/routers";
import { cleanupOldDailyStats, resetAnalyticsSlugCache } from "../src/lib/analytics";
import { baseUser, makeCtx, makeTestDb } from "./helpers";
import { schema } from "@company/db";

function dateRange(from = "2026-01-01", to = "2026-01-31") {
  return { from, to };
}

describe("Phase 7 analytics", () => {
  test("track rejects non-allow-listed paths and unsupported events", async () => {
    const { db } = makeTestDb();
    const caller = appRouter.createCaller(makeCtx({ db }) as never);
    for (const path of [
      "/random",
      "/admin",
      "/blog/../secret",
      "/blog/Invalid_Slug",
      "//contact",
    ]) {
      await expect(
        caller.public.analytics.track({ path, event: "page_view" }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    await expect(
      caller.public.analytics.track({ path: "/", event: "lead_submit" as never }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await db.select().from(schema.dailyStats)).length).toBe(0);

    for (const path of [
      "/",
      "/services",
      "/about",
      "/contact",
      "/portfolio",
      "/blog",
      "/blog/hello-world",
      "/portfolio/my-project",
    ]) {
      await expect(
        caller.public.analytics.track({ path, event: "page_view" }),
      ).resolves.toMatchObject({ ok: true, counted: true });
    }
  });

  test("track ignores bots and upserts a single counter per allowed event", async () => {
    const { db } = makeTestDb();
    const bot = appRouter.createCaller(
      makeCtx({ db, userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" }) as never,
    );
    await expect(
      bot.public.analytics.track({ path: "/services", event: "page_view" }),
    ).resolves.toMatchObject({ counted: false });
    expect((await db.select().from(schema.dailyStats)).length).toBe(0);

    const human = appRouter.createCaller(makeCtx({ db, userAgent: "Mozilla/5.0" }) as never);
    await human.public.analytics.track({ path: "/services", event: "page_view" });
    await human.public.analytics.track({ path: "/services", event: "page_view" });
    await human.public.analytics.track({ path: "/services", event: "cta_click" });

    const rows = await db.select().from(schema.dailyStats);
    expect(rows).toHaveLength(2);
    const pageView = rows.find((r) => r.event === "page_view");
    expect(pageView?.count).toBe(2);
    expect(pageView?.path).toBe("/services");
  });

  test("admin analytics endpoints aggregate indexed counters and guard division by zero", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values({
      ...baseUser,
      id: "admin1",
      email: "admin1@example.com",
      role: "admin",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(schema.dailyStats).values([
      { date: "2026-01-01", path: "/services", event: "page_view", count: 10, updatedAt: now },
      { date: "2026-01-01", path: "/blog/hello", event: "page_view", count: 5, updatedAt: now },
      { date: "2026-01-01", path: "/contact", event: "lead_submit", count: 2, updatedAt: now },
      {
        date: "2026-01-02",
        path: "/portfolio/project-one",
        event: "page_view",
        count: 3,
        updatedAt: now,
      },
      { date: "2026-01-02", path: "/", event: "cta_click", count: 4, updatedAt: now },
    ]);
    await db.insert(schema.leads).values([
      {
        id: "l1",
        name: "A",
        email: "a@example.com",
        message: "m",
        status: "new",
        createdAt: new Date("2026-01-01T12:00:00Z"),
        updatedAt: now,
      },
      {
        id: "l2",
        name: "B",
        email: "b@example.com",
        message: "m",
        status: "won",
        createdAt: new Date("2026-01-02T12:00:00Z"),
        updatedAt: now,
      },
    ]);
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "admin1", email: "admin1@example.com", role: "admin" },
        },
      }) as never,
    );

    const traffic = await admin.admin.analytics.trafficByDay(dateRange());
    expect(traffic.items.length).toBe(2);
    expect(traffic.items[0]?.views).toBe(15);
    expect(traffic.items[0]?.submissions).toBe(2);

    const top = await admin.admin.analytics.topPages(dateRange());
    expect(top.items.map((r: any) => r.path).sort()).toEqual(
      ["/blog/hello", "/portfolio/project-one", "/services"].sort(),
    );

    const conversion = await admin.admin.analytics.conversionRate(dateRange());
    expect(conversion.views).toBe(18);
    expect(conversion.submissions).toBe(2);
    expect(conversion.rate).toBeCloseTo(2 / 18);

    const submissions = await admin.admin.analytics.submissionsTrend(dateRange());
    expect(submissions.items[0]?.submissions).toBe(2);

    const funnel = await admin.admin.analytics.pipelineFunnel(dateRange());
    expect(funnel.items.find((i) => i.status === "new")?.count).toBe(1);
    expect(funnel.items.find((i) => i.status === "won")?.count).toBe(1);

    const empty = appRouter.createCaller(
      makeCtx({
        db: makeTestDb().db,
        session: { user: { ...baseUser, id: "admin2", role: "admin" } },
      }) as never,
    );
    await expect(
      empty.admin.analytics.conversionRate(dateRange("2026-02-01", "2026-02-28")),
    ).resolves.toMatchObject({ views: 0, submissions: 0, rate: 0 });
  });

  test("admin analytics enforces 90-day range cap and permissions", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.user).values([
      {
        ...baseUser,
        id: "admin1",
        email: "admin1@example.com",
        role: "admin",
        createdAt: now,
        updatedAt: now,
      },
      {
        ...baseUser,
        id: "editor1",
        email: "editor1@example.com",
        role: "editor",
        createdAt: now,
        updatedAt: now,
      },
      {
        ...baseUser,
        id: "staff1",
        email: "staff1@example.com",
        role: "staff",
        createdAt: now,
        updatedAt: now,
      },
    ]);
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "admin1", email: "admin1@example.com", role: "admin" },
        },
      }) as never,
    );
    await expect(
      admin.admin.analytics.trafficByDay(dateRange("2026-01-01", "2026-04-01")),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      admin.admin.analytics.conversionRate(dateRange("2026-04-01", "2026-01-01")),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      admin.admin.analytics.trafficByDay(dateRange("2026-01-01", "2026-01-bad")),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    for (const role of ["editor", "staff"] as const) {
      const caller = appRouter.createCaller(
        makeCtx({
          db,
          session: { user: { ...baseUser, id: `${role}1`, email: `${role}1@example.com`, role } },
        }) as never,
      );
      await expect(caller.admin.analytics.trafficByDay(dateRange())).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(caller.admin.analytics.pipelineFunnel(dateRange())).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
    const anon = appRouter.createCaller(makeCtx({ db, session: null }) as never);
    await expect(anon.admin.analytics.trafficByDay(dateRange())).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  test("unknown blog/portfolio slugs are bucketed without a D1 read per event", async () => {
    resetAnalyticsSlugCache();
    const { db } = makeTestDb();
    const now = new Date();
    await db.insert(schema.blogPosts).values({
      id: "post1",
      slug: "known-post",
      title: "Known",
      content: "# Known",
      status: "published",
      publishedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(schema.portfolioItems).values({
      id: "item1",
      slug: "known-project",
      title: "Known",
      published: true,
      publishedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const originalSelect = db.select.bind(db);
    let selectCalls = 0;
    (db as any).select = (...args: any[]) => {
      selectCalls += 1;
      return originalSelect(...args);
    };
    const caller = appRouter.createCaller(makeCtx({ db, userAgent: "Mozilla/5.0" }) as never);

    await caller.public.analytics.track({ path: "/blog/known-post", event: "page_view" });
    await caller.public.analytics.track({ path: "/portfolio/known-project", event: "page_view" });
    expect(selectCalls).toBe(2);
    selectCalls = 0;

    for (let i = 0; i < 20; i += 1) {
      await caller.public.analytics.track({ path: `/blog/unknown-${i}`, event: "page_view" });
      await caller.public.analytics.track({ path: `/portfolio/unknown-${i}`, event: "page_view" });
    }
    expect(selectCalls).toBe(0);

    const rows = await db.select().from(schema.dailyStats);
    expect(rows).toHaveLength(4);
    expect(rows.find((row) => row.path === "/blog/_unknown")?.count).toBe(20);
    expect(rows.find((row) => row.path === "/portfolio/_unknown")?.count).toBe(20);
    expect(rows.some((row) => row.path.startsWith("/blog/unknown-"))).toBe(false);
    expect(rows.some((row) => row.path.startsWith("/portfolio/unknown-"))).toBe(false);
    resetAnalyticsSlugCache();
  });

  test("daily stats retention deletes rows older than 400 days", async () => {
    const { db } = makeTestDb();
    const now = new Date("2026-08-01T03:00:00.000Z");
    await db.insert(schema.dailyStats).values([
      { date: "2024-01-01", path: "/", event: "page_view", count: 1, updatedAt: now },
      { date: "2026-07-31", path: "/", event: "page_view", count: 1, updatedAt: now },
    ]);

    const deleted = await cleanupOldDailyStats(db, now);
    expect(deleted).toBe(1);
    expect((await db.select().from(schema.dailyStats)).map((row) => row.date)).toEqual([
      "2026-07-31",
    ]);
  });
});
