import { useState } from "react";
import type { FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useFeedback } from "../FeedbackContext";
import { Panel } from "../components/ui";
import { trpc } from "../trpc";

export function AcceptInvitePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { notify } = useFeedback();
  const [password, setPassword] = useState("");
  const token = params.get("token") ?? "";
  const accept = useMutation(
    trpc.public.invites.accept.mutationOptions({
      onSuccess: () => {
        notify({
          tone: "success",
          title: "Invite accepted",
          message: "Sign in and complete TOTP enrollment to access the dashboard.",
          primaryAction: { label: "Go to login", to: "/admin/login" },
        });
        void navigate("/admin/login", { replace: true });
      },
    }),
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) {
      notify({
        tone: "error",
        title: "Invalid invite",
        message: "The invite link is missing its token.",
      });
      return;
    }
    try {
      await accept.mutateAsync({ token, password });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The invite could not be accepted.";
      notify({ tone: "error", title: "Invite failed", message });
    }
  };

  return (
    <div className="auth-layout">
      <Panel>
        <span className="brand-mark" style={{ width: 40, height: 40 }}>
          BT
        </span>
        <h1 className="auth-title">Accept invitation</h1>
        <p className="auth-copy">
          Set a password of at least 12 characters to activate your account.
        </p>
        <form onSubmit={submit}>
          <label className="field">
            <span className="field-label">Invite token</span>
            <input className="input mono" value={token} readOnly />
          </label>
          <label className="field">
            <span className="field-label">New password</span>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <button
            className="btn btn-primary btn-block"
            type="submit"
            disabled={accept.isPending || !token}
          >
            {accept.isPending ? "Activating..." : "Accept invite"}
          </button>
        </form>
      </Panel>
    </div>
  );
}
