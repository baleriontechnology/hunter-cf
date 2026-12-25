export interface TurnstileVerifyResult {
  ok: boolean;
  codes: string[];
}

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Verify a Cloudflare Turnstile token (free tier).
 * The testing secret `1x0000000000000000000000000000000AA` always passes.
 */
export async function verifyTurnstile(
  secret: string,
  token: string,
  remoteIp?: string | null,
): Promise<TurnstileVerifyResult> {
  const body = new URLSearchParams();
  body.set("secret", secret);
  body.set("response", token);
  if (remoteIp) body.set("remoteip", remoteIp);

  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body });
    const data = (await res.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };
    return { ok: res.ok && data.success === true, codes: data["error-codes"] ?? [] };
  } catch {
    return { ok: false, codes: ["verification-request-failed"] };
  }
}
