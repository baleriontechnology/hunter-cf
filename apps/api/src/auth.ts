import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, twoFactor } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";
import { schema } from "@company/db";
import type { Env } from "./env";
import { isProduction } from "./env";
import { createDb } from "./db";
import { hashPassword, resolveIterations, verifyPassword } from "./lib/password";

/**
 * Better Auth factory — one instance per request so the D1 binding is correct.
 *
 * - Invite-only: public sign-up is disabled (accounts come from a super admin
 *   invite or the seed script).
 * - Mandatory TOTP 2FA for admins is *enforced in tRPC* (protectedProcedure),
 *   not here, so the user can enroll after first login.
 */
export function createAuth(env: Env) {
  const db = createDb(env);

  // Better Auth's admin plugin needs its roles declared. Fine-grained
  // authorization still lives in our own RBAC map (packages/shared).
  const ac = createAccessControl(defaultStatements);
  const fullAdmin = ac.newRole({
    user: [
      "create",
      "list",
      "set-role",
      "ban",
      "impersonate",
      "delete",
      "set-password",
      "set-email",
      "set-phone",
      "get",
      "update",
    ],
    session: ["list", "revoke", "delete"],
  });
  const plainRole = ac.newRole({ user: [], session: [] });

  return betterAuth({
    appName: "Balerion Technology",
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.API_URL,
    basePath: "/api/auth",
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    trustedOrigins: [env.WEB_ORIGIN, env.API_URL],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      password: {
        hash: (password) => hashPassword(password, resolveIterations(env.PBKDF2_ITERATIONS)),
        verify: ({ hash, password }) => verifyPassword(password, hash),
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      cookiePrefix: "balerion",
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: isProduction(env),
      },
    },
    plugins: [
      twoFactor({ issuer: "Balerion Technology" }),
      admin({
        defaultRole: "staff",
        adminRoles: ["super_admin"],
        roles: {
          super_admin: fullAdmin,
          admin: plainRole,
          editor: plainRole,
          staff: plainRole,
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type SessionBundle = Awaited<ReturnType<Auth["api"]["getSession"]>>;
