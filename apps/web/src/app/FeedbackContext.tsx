import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { FEEDBACK_EVENT } from "./errors";
import type { FeedbackPayload } from "./errors";
import { FeedbackModal } from "./components/Modals";

type FeedbackContextValue = {
  notify: (payload: FeedbackPayload) => void;
  notifyError: (error: unknown, title?: string) => void;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [payload, setPayload] = useState<FeedbackPayload | null>(null);

  const notify = useCallback((next: FeedbackPayload) => setPayload(next), []);
  const notifyError = useCallback((error: unknown, title = "Request failed") => {
    const message = error instanceof Error ? error.message : "The request could not be completed.";
    setPayload({ tone: "error", title, message });
  }, []);

  useEffect(() => {
    const listener = (event: Event) => {
      setPayload((event as CustomEvent<FeedbackPayload>).detail);
    };
    window.addEventListener(FEEDBACK_EVENT, listener);
    return () => window.removeEventListener(FEEDBACK_EVENT, listener);
  }, []);

  const value = useMemo<FeedbackContextValue>(
    () => ({ notify, notifyError }),
    [notify, notifyError],
  );
  const active: FeedbackPayload = payload ?? { tone: "info", title: "", message: "" };

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <FeedbackModal
        open={Boolean(payload)}
        tone={active.tone}
        title={active.title}
        message={active.message}
        details={active.details}
        primaryAction={active.primaryAction}
        onClose={() => setPayload(null)}
      />
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  const context = useContext(FeedbackContext);
  if (!context) throw new Error("useFeedback must be used inside FeedbackProvider");
  return context;
}
