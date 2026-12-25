import { apiUrl } from "./trpc";

const authBaseUrl = `${apiUrl}/api/auth`;

type JsonRecord = Record<string, unknown>;

async function authFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(`${authBaseUrl}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });
  const payload = (await response.json().catch(() => ({}))) as JsonRecord | null;
  if (!response.ok) {
    const message =
      typeof payload?.message === "string"
        ? payload.message
        : typeof payload?.error === "string"
          ? payload.error
          : "Authentication request failed.";
    const error = new Error(message) as Error & { data?: { code?: string; httpStatus?: number } };
    error.data = {
      code: typeof payload?.code === "string" ? payload.code : undefined,
      httpStatus: response.status,
    };
    throw error;
  }
  return (payload ?? {}) as T;
}

export interface AuthSessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  twoFactorEnabled: boolean;
}

interface SessionResponse {
  user?: AuthSessionUser | null;
  session?: unknown;
}

interface SignInResponse {
  twoFactorRedirect?: boolean;
  twoFactorMethods?: string[];
}

export interface EnableTwoFactorResponse {
  method?: string;
  totpURI?: string;
  backupCodes?: string[];
}

export function getSession() {
  return authFetch<SessionResponse>("/get-session");
}

export function signInEmail(
  email: string,
  password: string,
  options?: { turnstileToken?: string },
) {
  const headers = new Headers();
  if (options?.turnstileToken) headers.set("x-turnstile-token", options.turnstileToken);
  return authFetch<SignInResponse>("/sign-in/email", {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password }),
  });
}

export function signOut() {
  return authFetch<JsonRecord>("/sign-out", { method: "POST" });
}

export function enableTwoFactor(password: string) {
  return authFetch<EnableTwoFactorResponse>("/two-factor/enable", {
    method: "POST",
    body: JSON.stringify({ method: "totp", password }),
  });
}

export function verifyTotp(code: string) {
  return authFetch<JsonRecord>("/two-factor/verify-totp", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export function verifyBackupCode(code: string) {
  return authFetch<JsonRecord>("/two-factor/verify-backup-code", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}
