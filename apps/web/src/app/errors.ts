export type FeedbackTone = "info" | "error" | "warning" | "success";

export interface FeedbackPayload {
  tone: FeedbackTone;
  title: string;
  message: string;
  details?: string;
  primaryAction?: {
    label: string;
    to?: string;
    onClick?: () => void;
  };
}

export const FEEDBACK_EVENT = "balerion:feedback";

type ApiErrorLike = {
  message?: unknown;
  code?: unknown;
  data?: {
    code?: unknown;
    httpStatus?: unknown;
  };
};

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  const candidate = error as ApiErrorLike;
  return typeof candidate?.message === "string"
    ? candidate.message
    : "The request could not be completed.";
}

function codeOf(error: unknown): string {
  const candidate = error as ApiErrorLike;
  if (typeof candidate?.data?.code === "string") return candidate.data.code;
  if (typeof candidate?.code === "string") return candidate.code;
  return "";
}

function statusOf(error: unknown): number {
  const candidate = error as ApiErrorLike;
  return typeof candidate?.data?.httpStatus === "number" ? candidate.data.httpStatus : 0;
}

export function isUnauthorized(error: unknown): boolean {
  const code = codeOf(error);
  return messageOf(error) === "UNAUTHORIZED" || code === "UNAUTHORIZED" || statusOf(error) === 401;
}

export function isTwoFactorRequired(error: unknown): boolean {
  return (
    messageOf(error) === "2FA_REQUIRED" || messageOf(error).toLowerCase().includes("two-factor")
  );
}

export function errorToFeedback(error: unknown): FeedbackPayload {
  const message = messageOf(error);
  const code = codeOf(error);
  if (isUnauthorized(error)) {
    return {
      tone: "warning",
      title: "Sign-in required",
      message: "Your session is no longer active. Sign in again to continue.",
      primaryAction: { label: "Go to login", to: "/admin/login" },
    };
  }
  if (isTwoFactorRequired(error)) {
    return {
      tone: "warning",
      title: "Two-factor verification required",
      message:
        "This action requires a verified second factor. Complete 2FA verification and try again.",
      primaryAction: { label: "Go to 2FA verify", to: "/admin/2fa/verify" },
    };
  }
  if (code === "FORBIDDEN" || message === "FORBIDDEN") {
    return {
      tone: "error",
      title: "Access denied",
      message: "Your role does not have permission for this action.",
    };
  }
  if (code === "TOO_MANY_REQUESTS" || message.toLowerCase().includes("too many")) {
    return {
      tone: "warning",
      title: "Too many requests",
      message,
    };
  }
  return {
    tone: "error",
    title: "Request failed",
    message,
    details: code || undefined,
  };
}

export function emitFeedback(payload: FeedbackPayload): void {
  window.dispatchEvent(new CustomEvent<FeedbackPayload>(FEEDBACK_EVENT, { detail: payload }));
}

export function emitApiError(error: unknown): void {
  emitFeedback(errorToFeedback(error));
}
