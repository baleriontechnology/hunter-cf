import { and, desc, eq, ne } from "drizzle-orm";
import { ROLE_PERMISSIONS, isRole, revokeSessionSchema } from "@company/shared";
import { schema } from "@company/db";
import { protectedProcedure, router, TRPCError } from "../trpc";
import { writeAudit } from "../lib/audit";

export const meRouter = router({
  me: protectedProcedure.query(({ ctx }) => {
    const { user } = ctx;
    const permissions = isRole(user.role) ? ROLE_PERMISSIONS[user.role] : [];
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        twoFactorEnabled: Boolean(user.twoFactorEnabled),
      },
      permissions,
    };
  }),

  sessions: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: schema.session.id,
        createdAt: schema.session.createdAt,
        updatedAt: schema.session.updatedAt,
        expiresAt: schema.session.expiresAt,
        userAgent: schema.session.userAgent,
      })
      .from(schema.session)
      .where(eq(schema.session.userId, ctx.user.id))
      .orderBy(desc(schema.session.updatedAt))
      .limit(50);
    return rows.map((s) => ({
      ...s,
      current: s.id === ctx.session.id,
    }));
  }),

  revokeSession: protectedProcedure.input(revokeSessionSchema).mutation(async ({ ctx, input }) => {
    const [row] = await ctx.db
      .select({ id: schema.session.id })
      .from(schema.session)
      .where(and(eq(schema.session.id, input.sessionId), eq(schema.session.userId, ctx.user.id)))
      .limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Session not found" });

    await ctx.db
      .delete(schema.session)
      .where(and(eq(schema.session.id, input.sessionId), eq(schema.session.userId, ctx.user.id)));

    await writeAudit(ctx.db, {
      actorId: ctx.user.id,
      action: "session.revoke",
      entity: "session",
      entityId: input.sessionId,
      diff: { self: input.sessionId === ctx.session.id },
      ipHash: await ctx.getIpHash(),
      userAgent: ctx.userAgent,
    });
    return { ok: true as const };
  }),

  revokeOtherSessions: protectedProcedure.mutation(async ({ ctx }) => {
    await ctx.db
      .delete(schema.session)
      .where(and(eq(schema.session.userId, ctx.user.id), ne(schema.session.id, ctx.session.id)));

    await writeAudit(ctx.db, {
      actorId: ctx.user.id,
      action: "session.revoke_others",
      entity: "user",
      entityId: ctx.user.id,
      diff: { keptSessionId: ctx.session.id },
      ipHash: await ctx.getIpHash(),
      userAgent: ctx.userAgent,
    });
    return { ok: true as const };
  }),
});
