import { and, eq } from "drizzle-orm";
import { acceptInviteSchema } from "@company/shared";
import { schema } from "@company/db";
import { publicProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { sha256Hex } from "../../lib/crypto";
import { newId } from "../../lib/id";
import { hashPassword, resolveIterations } from "../../lib/password";

interface InvitePayload {
  userId: string;
  email: string;
  name: string;
  role: string;
}

function parseInvite(value: string): InvitePayload | null {
  try {
    const parsed = JSON.parse(value) as Partial<InvitePayload>;
    if (
      typeof parsed.userId === "string" &&
      typeof parsed.email === "string" &&
      typeof parsed.name === "string" &&
      typeof parsed.role === "string"
    ) {
      return parsed as InvitePayload;
    }
    return null;
  } catch {
    return null;
  }
}

export const publicInvitesRouter = router({
  /**
   * Consume a one-time invite token and set the password. Public (the invitee
   * is not signed in yet) but protected by an unguessable, hashed, expiring
   * token and a strict password length.
   */
  accept: publicProcedure.input(acceptInviteSchema).mutation(async ({ ctx, input }) => {
    const identifier = `invite:${await sha256Hex(input.token)}`;
    const [row] = await ctx.db
      .select()
      .from(schema.verification)
      .where(eq(schema.verification.identifier, identifier))
      .limit(1);

    if (!row) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Invalid or expired invite",
      });
    }

    if (row.expiresAt.getTime() <= Date.now()) {
      await ctx.db
        .delete(schema.verification)
        .where(eq(schema.verification.identifier, identifier));
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Invalid or expired invite",
      });
    }

    const invite = parseInvite(row.value);
    if (!invite) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Invalid or expired invite",
      });
    }

    const [target] = await ctx.db
      .select({ id: schema.user.id, banned: schema.user.banned })
      .from(schema.user)
      .where(eq(schema.user.id, invite.userId))
      .limit(1);
    if (!target || target.banned) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Invalid or expired invite",
      });
    }

    const [existingAccount] = await ctx.db
      .select({ id: schema.account.id })
      .from(schema.account)
      .where(
        and(eq(schema.account.userId, invite.userId), eq(schema.account.providerId, "credential")),
      )
      .limit(1);
    if (existingAccount) {
      // Already activated; burn the token and refuse.
      await ctx.db
        .delete(schema.verification)
        .where(eq(schema.verification.identifier, identifier));
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "This invite has already been used",
      });
    }

    const now = new Date();
    const passwordHash = await hashPassword(
      input.password,
      resolveIterations(ctx.env.PBKDF2_ITERATIONS),
    );

    await ctx.db.insert(schema.account).values({
      id: newId(),
      accountId: invite.userId,
      providerId: "credential",
      userId: invite.userId,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db
      .update(schema.user)
      .set({ emailVerified: true, updatedAt: now })
      .where(eq(schema.user.id, invite.userId));

    await ctx.db.delete(schema.verification).where(eq(schema.verification.identifier, identifier));

    await writeAudit(ctx.db, {
      actorId: null,
      action: "team.accept_invite",
      entity: "user",
      entityId: invite.userId,
      diff: { email: invite.email, role: invite.role },
      ipHash: await ctx.getIpHash(),
      userAgent: ctx.userAgent,
    });

    return { ok: true as const };
  }),
});
