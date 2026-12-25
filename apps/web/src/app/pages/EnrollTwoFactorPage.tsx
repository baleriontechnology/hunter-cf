import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { useFeedback } from "../FeedbackContext";
import { Panel } from "../components/ui";

function secretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

export function EnrollTwoFactorPage() {
  const { phase, enrollTwoFactor, verify } = useAuth();
  const { notify } = useFeedback();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [totpUri, setTotpUri] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revealSecret, setRevealSecret] = useState(false);
  const [showBackupCodes, setShowBackupCodes] = useState(false);

  useEffect(() => {
    if (phase === "guest") void navigate("/admin/login", { replace: true });
    if (phase === "pending") void navigate("/admin/2fa/verify", { replace: true });
    if (phase === "ready") void navigate("/admin", { replace: true });
  }, [phase, navigate]);

  const start = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await enrollTwoFactor(password);
      if (!result.totpURI) throw new Error("The server did not return a TOTP setup URI.");
      setTotpUri(result.totpURI);
      setBackupCodes(result.backupCodes ?? []);
      setRevealSecret(false);
      setShowBackupCodes(false);
      setAcknowledged(false);
      notify({ tone: "success", title: "Authenticator setup ready", message: "Scan the QR code, then verify a 6-digit code. Backup codes are available in a separate step." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "TOTP enrollment failed.";
      notify({ tone: "error", title: "TOTP enrollment failed", message });
    } finally {
      setBusy(false);
    }
  };

  const finish = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await verify(code, "totp");
      notify({ tone: "success", title: "Two-factor enabled", message: "Your account now requires TOTP." });
      void navigate("/admin", { replace: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Verification failed.";
      notify({ tone: "error", title: "Verification failed", message });
    } finally {
      setBusy(false);
    }
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(secretFromUri(totpUri));
      notify({ tone: "success", title: "Secret copied", message: "Add the secret to your authenticator app." });
    } catch {
      notify({ tone: "error", title: "Copy failed", message: "Copy the secret manually." });
    }
  };

  const copyCodes = async () => {
    try {
      await navigator.clipboard.writeText(backupCodes.join("\n"));
      notify({ tone: "success", title: "Backup codes copied", message: "Store them in a secure password manager." });
    } catch {
      notify({ tone: "error", title: "Copy failed", message: "Select and copy the codes manually." });
    }
  };

  const downloadCodes = () => {
    const blob = new Blob([backupCodes.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "balerion-2fa-backup-codes.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const secret = secretFromUri(totpUri);

  return (
    <div className="auth-layout">
      <Panel className="auth-panel wide">
        <span className="brand-mark" style={{ width: 40, height: 40 }}>BT</span>
        <h1 className="auth-title">Enable two-factor authentication</h1>
        <p className="auth-copy">TOTP is mandatory for every admin account. Avoid screenshots and do not share enrollment secrets.</p>
        {!totpUri ? (
          <form onSubmit={start} autoComplete="off">
            <label className="field">
              <span className="field-label">Confirm password</span>
              <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? "Generating setup..." : "Generate TOTP setup"}</button>
          </form>
        ) : (
          <div className="stack">
            <div className="row" style={{ alignItems: "center" }}>
              <div className="qr"><QRCodeSVG value={totpUri} size={168} fgColor="#0B0D12" bgColor="#FFFFFF" /></div>
              <div style={{ flex: "1 1 240px" }}>
                <p className="card-subtitle">Scan with your authenticator app. The QR code is the primary setup method.</p>
                <div className="divider" />
                <div className="row" style={{ alignItems: "center" }}>
                  <strong className="small">Authenticator secret</strong>
                  <button type="button" className="btn btn-small" onClick={() => setRevealSecret((v) => !v)}>{revealSecret ? "Hide secret" : "Reveal secret"}</button>
                </div>
                {revealSecret ? (
                  <div style={{ marginTop: 8 }}>
                    <p className="mono small" style={{ wordBreak: "break-all", margin: 0 }}>{secret}</p>
                    <button type="button" className="btn btn-small" style={{ marginTop: 8 }} onClick={() => void copySecret()}>Copy secret</button>
                  </div>
                ) : <p className="small muted" style={{ marginTop: 8 }}>Hidden by default to reduce shoulder-surfing risk.</p>}
              </div>
            </div>
            <div className="divider" />
            <div>
              <h3 className="card-title">Backup codes</h3>
              <p className="card-subtitle">Single-use recovery codes. Save them in a password manager before finishing.</p>
              {!showBackupCodes ? (
                <button type="button" className="btn" onClick={() => setShowBackupCodes(true)}>Generate / View backup codes</button>
              ) : (
                <>
                  <ul className="backup-codes">{backupCodes.map((backupCode) => <li key={backupCode}>{backupCode}</li>)}</ul>
                  <div className="row">
                    <button type="button" className="btn" onClick={() => void copyCodes()}>Copy All</button>
                    <button type="button" className="btn" onClick={downloadCodes}>Download .txt</button>
                  </div>
                  <label className="checkbox-row">
                    <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
                    I saved the backup codes in a secure location.
                  </label>
                </>
              )}
            </div>
            <div className="divider" />
            <form onSubmit={finish} autoComplete="off">
              <label className="field">
                <span className="field-label">6-digit verification code</span>
                <input className="input mono" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
              </label>
              <button className="btn btn-primary btn-block" type="submit" disabled={busy || !acknowledged || !showBackupCodes}>{busy ? "Verifying..." : "Verify and enable 2FA"}</button>
              {!showBackupCodes || !acknowledged ? <p className="small muted" style={{ marginTop: 8 }}>View and acknowledge backup codes before enabling 2FA.</p> : null}
            </form>
          </div>
        )}
      </Panel>
    </div>
  );
}