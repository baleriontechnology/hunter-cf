import { and, desc, eq, gte, inArray, like, lte, or, sql } from "drizzle-orm";
import { LEAD_STATUSES, analyticsRangeSchema } from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, router } from "../../trpc";
import { analyticsDateBounds } from "../../lib/analytics";

export const adminAnalyticsRouter = router({
  trafficByDay: permissionProcedure("analytics.read")
    .input(analyticsRangeSchema)
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({
          date: schema.dailyStats.date,
          views: sql<number>`COALESCE(SUM(CASE WHEN ${schema.dailyStats.event} = 'page_view' THEN ${schema.dailyStats.count} ELSE 0 END), 0)`,
          ctaClicks: sql<number>`COALESCE(SUM(CASE WHEN ${schema.dailyStats.event} = 'cta_click' THEN ${schema.dailyStats.count} ELSE 0 END), 0)`,
          submissions: sql<number>`COALESCE(SUM(CASE WHEN ${schema.dailyStats.event} = 'lead_submit' THEN ${schema.dailyStats.count} ELSE 0 END), 0)`,
        })
        .from(schema.dailyStats)
        .where(and(gte(schema.dailyStats.date, input.from), lte(schema.dailyStats.date, input.to)))
        .groupBy(schema.dailyStats.date)
        .orderBy(schema.dailyStats.date)
        .limit(100);
      return { items: rows };
    }),

  topPages: permissionProcedure("analytics.read")
    .input(analyticsRangeSchema)
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({
          path: schema.dailyStats.path,
          views: sql<number>`SUM(${schema.dailyStats.count})`,
        })
        .from(schema.dailyStats)
        .where(
          and(
            gte(schema.dailyStats.date, input.from),
            lte(schema.dailyStats.date, input.to),
            eq(schema.dailyStats.event, "page_view"),
            or(
              eq(schema.dailyStats.path, "/services"),
              like(schema.dailyStats.path, "/portfolio%"),
              like(schema.dailyStats.path, "/blog%"),
            ),
          ),
        )
        .groupBy(schema.dailyStats.path)
        .orderBy(desc(sql`SUM(${schema.dailyStats.count})`))
        .limit(20);
      return { items: rows };
    }),

  conversionRate: permissionProcedure("analytics.read")
    .input(analyticsRangeSchema)
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db
        .select({
          views: sql<number>`COALESCE(SUM(CASE WHEN ${schema.dailyStats.event} = 'page_view' THEN ${schema.dailyStats.count} ELSE 0 END), 0)`,
          submissions: sql<number>`COALESCE(SUM(CASE WHEN ${schema.dailyStats.event} = 'lead_submit' THEN ${schema.dailyStats.count} ELSE 0 END), 0)`,
        })
        .from(schema.dailyStats)
        .where(
          and(
            gte(schema.dailyStats.date, input.from),
            lte(schema.dailyStats.date, input.to),
            inArray(schema.dailyStats.event, ["page_view", "lead_submit"]),
          ),
        )
        .limit(1);
      const views = Number(row?.views ?? 0);
      const submissions = Number(row?.submissions ?? 0);
      return {
        views,
        submissions,
        rate: views === 0 ? 0 : submissions / views,
      };
    }),

  submissionsTrend: permissionProcedure("analytics.read")
    .input(analyticsRangeSchema)
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db
        .select({
          date: schema.dailyStats.date,
          submissions: sql<number>`SUM(${schema.dailyStats.count})`,
        })
        .from(schema.dailyStats)
        .where(
          and(
            gte(schema.dailyStats.date, input.from),
            lte(schema.dailyStats.date, input.to),
            eq(schema.dailyStats.event, "lead_submit"),
          ),
        )
        .groupBy(schema.dailyStats.date)
        .orderBy(schema.dailyStats.date)
        .limit(100);
      return { items: rows };
    }),

  pipelineFunnel: permissionProcedure("analytics.read")
    .input(analyticsRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to } = analyticsDateBounds(input.from, input.to);
      const rows = await ctx.db
        .select({
          status: schema.leads.status,
          count: sql<number>`COUNT(*)`,
        })
        .from(schema.leads)
        .where(and(gte(schema.leads.createdAt, from), lte(schema.leads.createdAt, to)))
        .groupBy(schema.leads.status)
        .limit(20);
      const counts = new Map(rows.map((r) => [r.status, Number(r.count)]));
      return {
        items: LEAD_STATUSES.map((status) => ({
          status,
          count: counts.get(status) ?? 0,
        })),
      };
    }),
});
