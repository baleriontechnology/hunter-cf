import { initTRPC, TRPCError } from "@trpc/server";
import type { Permission } from "@company/shared";
import { isRole, roleHasPermission } from "@company/shared";
import type { Context } from "./context";

const t = initTRPC.context<Context>().create();

export const router = t.router;
export const middleware = t.middleware;
export const publicProcedure = t.procedure;

type SessionBundle = NonNullable<Awaited<ReturnType<Context["getSession"]>>>;
export type AuthUser = SessionBundle["user"];
export type AuthSession = SessionBundle["session"];

/**
 * Requires an active user AND an enrolled 2FA factor. Disabled users are
 * rejected on every request. Third-party callers get a generic error.
 */
export const protectedProcedure = t.procedure.use(async ({ ctx, next }) => {
  const bundle = await ctx.getSession();
  if (!bundle) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "UNAUTHORIZED" });
  }
  const user = bundle.user;
  if (user.banned) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "UNAUTHORIZED" });
  }
  if (!user.twoFactorEnabled) {
    throw new TRPCError({ code: "FORBIDDEN", message: "2FA_REQUIRED" });
  }
  return next({
    ctx: { ...ctx, user, session: bundle.session, sessionBundle: bundle },
  });
});

/**
 * Requires a specific permission from the RBAC map in `@company/shared`.
 * Never do ad-hoc role checks in routers.
 */
export function permissionProcedure(permission: Permission) {
  return protectedProcedure.use(async ({ ctx, next }) => {
    const { user } = ctx;
    if (!isRole(user.role) || !roleHasPermission(user.role, permission)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "FORBIDDEN" });
    }
    return next();
  });
}

export { TRPCError };
