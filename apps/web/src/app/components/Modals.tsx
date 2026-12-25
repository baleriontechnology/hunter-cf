import { useNavigate } from "react-router-dom";
import type { FeedbackPayload, FeedbackTone } from "../errors";

const toneLabels: Record<FeedbackTone, string> = {
  info: "Information",
  error: "Error",
  warning: "Warning",
  success: "Success",
};

export function FeedbackModal({
  open,
  tone,
  title,
  message,
  details,
  primaryAction,
  onClose,
}: FeedbackPayload & { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span
              className={
                tone === "warning" || tone === "error" ? "badge badge-orange" : "badge badge-blue"
              }
            >
              {toneLabels[tone]}
            </span>
            <h2 className="modal-title" style={{ marginTop: 8 }}>
              {title}
            </h2>
          </div>
        </div>
        <div className="modal-body">
          <p className="muted" style={{ margin: 0 }}>
            {message}
          </p>
          {details ? <pre className="modal-detail">{details}</pre> : null}
        </div>
        <div className="modal-foot">
          {primaryAction ? (
            <button
              type="button"
              className={
                tone === "error" || tone === "warning" ? "btn btn-danger" : "btn btn-primary"
              }
              onClick={() => {
                primaryAction.onClick?.();
                if (primaryAction.to) void navigate(primaryAction.to);
                onClose();
              }}
            >
              {primaryAction.label}
            </button>
          ) : null}
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDeleteModal({
  open,
  itemType,
  itemLabel,
  impactNote,
  isDeleting,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  itemType: string;
  itemLabel: string;
  impactNote: string;
  isDeleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onCancel}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Delete ${itemType}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="badge badge-orange">Destructive action</span>
            <h2 className="modal-title" style={{ marginTop: 8 }}>
              Delete {itemType}
            </h2>
          </div>
        </div>
        <div className="modal-body">
          <p style={{ margin: 0 }}>
            <strong>{itemLabel}</strong>
          </p>
          <p className="muted" style={{ margin: "8px 0 0" }}>
            {impactNote}
          </p>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onCancel} disabled={isDeleting}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={onConfirm}
            disabled={isDeleting}
          >
            {isDeleting ? "Deleting..." : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
