import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { useFeedback } from "../FeedbackContext";
import { Panel } from "../components/ui";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
    };
  }
}

const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";

export function LoginPage() {
  const { phase, signIn } = useAuth();
  const { notify } = useFeedback();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const turnstileRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (phase === "loading" || phase === "guest") return;
    if (phase === "ready") void navigate("/admin", { replace: true });
    if (phase === "pending") void navigate("/admin/2fa/verify", { replace: true });
    if (phase === "enroll") void navigate("/admin/2fa/enroll", { replace: true });
  }, [phase, navigate]);

  useEffect(() => {
    if (!turnstileSiteKey || !turnstileRef.current) return;
    const render = () => {
      if (!turnstileRef.current || !window.turnstile || widgetIdRef.current) return;
      widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: turnstileSiteKey,
        callback: (token) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => setTurnstileToken(""),
      });
    };
    if (window.turnstile) {
      render();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>("script[data-turnstile='true']");
    if (existing) {
      existing.addEventListener("load", render);
      return () => existing.removeEventListener("load", render);
    }
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.dataset.turnstile = "true";
    script.addEventListener("load", render);
    document.head.appendChild(script);
    return () => script.removeEventListener("load", render);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (turnstileSiteKey && !turnstileToken) {
      notify({
        tone: "warning",
        title: "Turnstile required",
        message: "Complete the Turnstile check before signing in.",
      });
      return;
    }
    setBusy(true);
    try {
      const result = await signIn(email, password, { turnstileToken: turnstileToken || undefined });
      if (result.twoFactorRedirect) {
        notify({
          tone: "info",
          title: "Second factor required",
          message: "Enter the 6-digit code from your authenticator app.",
          primaryAction: { label: "Go to 2FA verify", to: "/admin/2fa/verify" },
        });
        return;
      }
      void navigate("/admin", { replace: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sign-in failed.";
      notify({ tone: "error", title: "Sign-in failed", message });
      if (window.turnstile && widgetIdRef.current) window.turnstile.reset(widgetIdRef.current);
      setTurnstileToken("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-layout">
      <Panel>
        <span className="brand-mark" style={{ width: 40, height: 40 }}>
          BT
        </span>
        <h1 className="auth-title">Admin sign in</h1>
        <p className="auth-copy">Balerion Technology operations console.</p>
        <form onSubmit={submit}>
          <label className="field">
            <span className="field-label">Email</span>
            <input
              className="input"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <div className="turnstile-slot">
            {turnstileSiteKey ? (
              <div ref={turnstileRef} />
            ) : (
              <span>Turnstile not configured</span>
            )}
          </div>
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <div className="login-links">
          <a href="/admin/accept-invite">Accept invite</a>
          <a href="/admin/2fa/verify">Use a backup code</a>
        </div>
      </Panel>
    </div>
  );
}
