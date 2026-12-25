import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Permission } from "@company/shared";
import {
  enableTwoFactor,
  getSession,
  signInEmail,
  signOut as signOutRequest,
  verifyBackupCode,
  verifyTotp,
} from "./authApi";
import type { AuthSessionUser, EnableTwoFactorResponse } from "./authApi";
import { emitApiError, isTwoFactorRequired, isUnauthorized } from "./errors";
import { trpcClient } from "./trpc";

export type AuthPhase = "loading" | "guest" | "pending" | "enroll" | "ready";

type AuthContextValue = {
  phase: AuthPhase;
  user: AuthSessionUser | null;
  permissions: readonly Permission[];
  can: (permission: Permission) => boolean;
  refresh: () => Promise<void>;
  signIn: (
    email: string,
    password: string,
    options?: { turnstileToken?: string },
  ) => Promise<{ twoFactorRedirect: boolean }>;
  enrollTwoFactor: (password: string) => Promise<EnableTwoFactorResponse>;
  verify: (code: string, method: "totp" | "backup") => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<AuthPhase>("loading");
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [permissions, setPermissions] = useState<readonly Permission[]>([]);

  const refresh = useCallback(async () => {
    try {
      const session = await getSession();
      const sessionUser = session?.user ?? null;
      if (!sessionUser) {
        setUser(null);
        setPermissions([]);
        setPhase((previous) => (previous === "pending" ? "pending" : "guest"));
        return;
      }
      setUser(sessionUser);
      if (!sessionUser.twoFactorEnabled) {
        setPermissions([]);
        setPhase("enroll");
        return;
      }
      try {
        const me = await trpcClient.me.me.query();
        const meUser = me?.user ?? null;
        if (!meUser) {
          setUser(null);
          setPermissions([]);
          setPhase("guest");
          return;
        }
        setUser({ ...sessionUser, ...meUser, role: meUser.role ?? sessionUser.role });
        setPermissions(me.permissions ?? []);
        setPhase("ready");
      } catch (error) {
        if (isTwoFactorRequired(error)) {
          setPhase("pending");
          return;
        }
        if (isUnauthorized(error)) {
          setUser(null);
          setPermissions([]);
          setPhase("guest");
          return;
        }
        emitApiError(error);
        setPhase("ready");
      }
    } catch (error) {
      if (isUnauthorized(error)) {
        setUser(null);
        setPermissions([]);
        setPhase("guest");
        return;
      }
      emitApiError(error);
      setPhase("guest");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(
    async (email: string, password: string, options?: { turnstileToken?: string }) => {
      const result = await signInEmail(email, password, options);
      if (result.twoFactorRedirect) {
        setPhase("pending");
        return { twoFactorRedirect: true };
      }
      await refresh();
      return { twoFactorRedirect: false };
    },
    [refresh],
  );

  const enrollTwoFactor = useCallback((password: string) => enableTwoFactor(password), []);

  const verify = useCallback(
    async (code: string, method: "totp" | "backup") => {
      if (method === "backup") await verifyBackupCode(code);
      else await verifyTotp(code);
      await refresh();
    },
    [refresh],
  );

  const signOut = useCallback(async () => {
    await signOutRequest();
    setUser(null);
    setPermissions([]);
    setPhase("guest");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      phase,
      user,
      permissions,
      can: (permission) => permissions.includes(permission),
      refresh,
      signIn,
      enrollTwoFactor,
      verify,
      signOut,
    }),
    [phase, user, permissions, refresh, signIn, enrollTwoFactor, verify, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
