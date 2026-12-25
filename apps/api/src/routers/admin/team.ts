import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import {
  deleteUserSchema,
  inviteUserSchema,
  setUserEnabledSchema,
  updateUserRoleSchema,
} from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";
import { sha256Hex } from "../../lib/crypto";
import { randomToken } from "../../lib/token";

const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const userIdSchema = z.strictObject({ userId: z.string().min(1).max(64) });

const ACTIVE_SUPER_ADMIN_COUNT = sql<number>`(SELECT COUNT(*) FROM "user" WHERE "role" = 'super_admin' AND "banned" = 0)`;

async function protectedMutationFailed(db: any, userId: string): Promise<never> {
  const [target] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  if (!target) {
    throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
  }
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: "Cannot modify the last active super admin",
  });
}

export const adminTeamRouter = router({
  list: permissionProcedure("team.manage").query(async ({ ctx }) => {
    const items = await ctx.db
      .select({
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
        role: schema.user.role,
        banned: schema.user.banned,
        twoFactorEnabled: schema.user.twoFactorEnabled,
        createdAt: schema.user.createdAt,
      })
      .from(schema.user)
      .orderBy(schema.user.createdAt)
      .limit(500);
    return { items };
  }),

  invite: permissionProcedure("team.manage")
    .input(inviteUserSchema)
    .mutation(async ({ ctx, input }) => {
      const email = input.email.trim().toLowerCase();
      const [existing] = await ctx.db
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(schema.user.email, email))
        .limit(1);
      if (existing) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "A user with this email already exists",
        });
      }

      const now = new Date();
      const userId = newId();
      await ctx.db.insert(schema.user).values({
        id: userId,
        name: input.name,
        email,
        emailVerified: false,
        role: input.role,
        banned: false,
        twoFactorEnabled: false,
        createdAt: now,
        updatedAt: now,
      });

      const token = randomToken(32);
      const tokenHash = await sha256Hex(token);
      await ctx.db.insert(schema.verification).values({
        id: newId(),
        identifier: `invite:${tokenHash}`,
        value: JSON.stringify({
          userId,
          email,
          name: input.name,
          role: input.role,
        }),
        expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
        createdAt: now,
        updatedAt: now,
      });

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "team.invite",
        entity: "user",
        entityId: userId,
        diff: { email, role: input.role },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });

      const inviteUrl = `${ctx.env.WEB_ORIGIN}/admin/accept-invite?token=${encodeURIComponent(token)}`;
      const devLike = ctx.env.ENVIRONMENT !== "production";
      return {
        ok: true as const,
        userId,
        inviteUrl: devLike ? inviteUrl : null,
        expiresAt: Math.floor((now.getTime() + INVITE_TTL_MS) / 1000),
      };
    }),

  updateRole: permissionProcedure("team.manage")
    .input(updateUserRoleSchema)
    .mutation(async ({ ctx, input }) => {
      const updated = await ctx.db
        .update(schema.user)
        .set({ role: input.role, updatedAt: new Date() })
        .where(
          and(
            eq(schema.user.id, input.userId),
            sql`(${schema.user.role} <> 'super_admin' OR ${schema.user.banned} = 1 OR ${input.role} = 'super_admin' OR ${ACTIVE_SUPER_ADMIN_COUNT} > 1)`,
          ),
        )
        .returning({ id: schema.user.id });
      if (updated.length === 0) {
        return protectedMutationFailed(ctx.db, input.userId);
      }

      const [target] = await ctx.db
        .select({ role: schema.user.role })
        .from(schema.user)
        .where(eq(schema.user.id, input.userId))
        .limit(1);
      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "team.role_change",
        entity: "user",
        entityId: input.userId,
        diff: { from: target?.role ?? null, to: input.role },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const };
    }),

  setEnabled: permissionProcedure("team.manage")
    .input(setUserEnabledSchema)
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      if (!input.enabled) {
        if (input.userId === ctx.user.id) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Cannot disable your own account",
          });
        }
        const updated = await ctx.db
          .update(schema.user)
          .set({ banned: true, updatedAt: now })
          .where(
            and(
              eq(schema.user.id, input.userId),
              eq(schema.user.banned, false),
              sql`(${schema.user.role} <> 'super_admin' OR ${ACTIVE_SUPER_ADMIN_COUNT} > 1)`,
            ),
          )
          .returning({ id: schema.user.id });
        if (updated.length === 0) {
          return protectedMutationFailed(ctx.db, input.userId);
        }
        await ctx.db.delete(schema.session).where(eq(schema.session.userId, input.userId));
      } else {
        const result = await ctx.db
          .update(schema.user)
          .set({ banned: false, updatedAt: now })
          .where(and(eq(schema.user.id, input.userId), eq(schema.user.banned, true)))
          .returning({ id: schema.user.id });
        if (result.length === 0) {
          const [target] = await ctx.db
            .select({ id: schema.user.id })
            .from(schema.user)
            .where(eq(schema.user.id, input.userId))
            .limit(1);
          if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
        }
      }

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: input.enabled ? "team.enable" : "team.disable",
        entity: "user",
        entityId: input.userId,
        diff: { banned: !input.enabled },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const };
    }),

  revokeSessions: permissionProcedure("team.manage")
    .input(userIdSchema)
    .mutation(async ({ ctx, input }) => {
      const [target] = await ctx.db
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(schema.user.id, input.userId))
        .limit(1);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      await ctx.db.delete(schema.session).where(eq(schema.session.userId, input.userId));
      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "team.revoke_sessions",
        entity: "user",
        entityId: input.userId,
        diff: null,
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const };
    }),

  resetTwoFactor: permissionProcedure("team.manage")
    .input(userIdSchema)
    .mutation(async ({ ctx, input }) => {
      const [target] = await ctx.db
        .select({ id: schema.user.id, twoFactorEnabled: schema.user.twoFactorEnabled })
        .from(schema.user)
        .where(eq(schema.user.id, input.userId))
        .limit(1);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });

      await ctx.db.delete(schema.twoFactor).where(eq(schema.twoFactor.userId, input.userId));
      await ctx.db
        .update(schema.user)
        .set({ twoFactorEnabled: false, updatedAt: new Date() })
        .where(eq(schema.user.id, input.userId));
      await ctx.db.delete(schema.session).where(eq(schema.session.userId, input.userId));

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "team.reset_two_factor",
        entity: "user",
        entityId: input.userId,
        diff: { twoFactorEnabledBefore: target.twoFactorEnabled },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const };
    }),

  remove: permissionProcedure("team.manage")
    .input(deleteUserSchema)
    .mutation(async ({ ctx, input }) => {
      if (input.userId === ctx.user.id) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cannot delete your own account" });
      }
      const [target] = await ctx.db
        .select({ id: schema.user.id, role: schema.user.role, banned: schema.user.banned, email: schema.user.email })
        .from(schema.user)
        .where(eq(schema.user.id, input.userId))
        .limit(1);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      if (target.role === "super_admin" && !target.banned) {
        const [{ count }] = await ctx.db
          .select({ count: sql<number>`count(*)` })
          .from(schema.user)
          .where(and(eq(schema.user.role, "super_admin"), eq(schema.user.banned, false), ne(schema.user.id, input.userId)));
        if (Number(count) < 1) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Cannot delete the last active super admin" });
        }
      }

      await ctx.db.delete(schema.session).where(eq(schema.session.userId, input.userId));
      await ctx.db.delete(schema.account).where(eq(schema.account.userId, input.userId));
      await ctx.db.delete(schema.twoFactor).where(eq(schema.twoFactor.userId, input.userId));
      await ctx.db.delete(schema.user).where(eq(schema.user.id, input.userId));

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "team.delete",
        entity: "user",
        entityId: input.userId,
        diff: { email: target.email, role: target.role },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return { ok: true as const };
    }),
});
