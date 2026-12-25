import { analyticsTrackSchema } from "@company/shared";
import { publicProcedure, router } from "../../trpc";
import {
  canonicalAnalyticsPath,
  isBotUserAgent,
  upsertDailyStat,
  utcDateString,
} from "../../lib/analytics";

export const publicAnalyticsRouter = router({
  track: publicProcedure.input(analyticsTrackSchema).mutation(async ({ ctx, input }) => {
    if (isBotUserAgent(ctx.userAgent)) {
      return { ok: true as const, counted: false as const };
    }

    const now = new Date();
    await upsertDailyStat(ctx.db, {
      date: utcDateString(now),
      path: await canonicalAnalyticsPath(ctx.db, input.path),
      event: input.event,
    });
    return { ok: true as const, counted: true as const };
  }),
});
