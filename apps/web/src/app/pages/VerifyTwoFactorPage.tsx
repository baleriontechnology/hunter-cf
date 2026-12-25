import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { useFeedback } from "../FeedbackContext";
import { Panel } from "../components/ui";

export function VerifyTwoFactorPage() {
  const { phase, verify } = useAuth();
  const { notify } = useFeedback();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"totp" | "backup">("totp");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (phase === "guest") void navigate("/admin/login", { replace: true });
    if (phase === "enroll") void navigate("/admin/2fa/enroll", { replace: true });
    if (phase === "ready") void navigate("/admin", { replace: true });
  }, [phase, navigate]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await verify(code, mode);
      notify({
        tone: "success",
        title: "Verification complete",
        message: "You can continue to the dashboard.",
      });
      void navigate("/admin", { replace: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Verification failed.";
      notify({ tone: "error", title: "Verification failed", message });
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
        <h1 className="auth-title">Verify two-factor authentication</h1>
        <p className="auth-copy">Enter a current authenticator code or a single-use backup code.</p>
        <div className="tabs">
          <button
            type="button"
            className={mode === "totp" ? "tab active" : "tab"}
            onClick={() => {
              setMode("totp");
              setCode("");
            }}
          >
            Authenticator
          </button>
          <button
            type="button"
            className={mode === "backup" ? "tab active" : "tab"}
            onClick={() => {
              setMode("backup");
              setCode("");
            }}
          >
            Backup code
          </button>
        </div>
        <form onSubmit={submit}>
          <label className="field">
            <span className="field-label">{mode === "totp" ? "6-digit code" : "Backup code"}</span>
            <input
              className="input mono"
              inputMode={mode === "totp" ? "numeric" : "text"}
              maxLength={mode === "totp" ? 6 : 32}
              pattern={mode === "totp" ? "[0-9]{6}" : undefined}
              required
              value={code}
              onChange={(event) =>
                setCode(
                  mode === "totp"
                    ? event.target.value.replace(/\D/g, "").slice(0, 6)
                    : event.target.value.trim().slice(0, 32),
                )
              }
            />
          </label>
          <button className="btn btn-primary btn-block" type="submit" disabled={busy || !code}>
            {busy ? "Verifying..." : "Verify"}
          </button>
        </form>
        <div className="login-links">
          <a href="/admin/login">Back to sign in</a>
        </div>
      </Panel>
    </div>
  );
}
