import { useState } from "react";
import type { ReactNode } from "react";
import { ConfirmDeleteModal } from "./Modals";

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`panel ${className}`.trim()}>{children}</div>;
}

export function DeleteButton({
  itemType,
  itemLabel,
  impactNote,
  onDelete,
  disabled,
  label = "Delete",
  className = "",
  style,
}: {
  itemType: string;
  itemLabel: string;
  impactNote: string;
  onDelete: () => void | Promise<void>;
  disabled?: boolean;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`btn btn-danger btn-small ${className}`.trim()}
        style={style}
        disabled={disabled || busy}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      <ConfirmDeleteModal
        open={open}
        itemType={itemType}
        itemLabel={itemLabel}
        impactNote={impactNote}
        isDeleting={busy}
        onCancel={() => setOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await onDelete();
            setOpen(false);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

export function DashboardCard({
  title,
  subtitle,
  onDelete,
  deleteLabel,
  impactNote,
  deleteDisabled,
  actions,
  children,
  bodyClassName = "",
}: {
  title: string;
  subtitle?: string;
  onDelete?: () => void | Promise<void>;
  deleteLabel?: string;
  impactNote?: string;
  deleteDisabled?: boolean;
  actions?: ReactNode;
  children: ReactNode;
  bodyClassName?: string;
}) {
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h3 className="card-title">{title}</h3>
          {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
        </div>
        <div className="card-actions">
          {actions}
          {onDelete && deleteLabel && impactNote ? (
            <DeleteButton
              itemType="card"
              itemLabel={deleteLabel}
              impactNote={impactNote}
              onDelete={onDelete}
              disabled={deleteDisabled}
            />
          ) : null}
        </div>
      </div>
      <div className={`card-body ${bodyClassName}`.trim()}>{children}</div>
    </section>
  );
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  actions,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="drawer-backdrop" role="presentation" onMouseDown={onClose}>
      <aside
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="drawer-head">
          <div>
            <h2 className="drawer-title">{title}</h2>
            {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
          </div>
          <div className="card-actions">
            {actions}
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              aria-label="Close drawer"
            >
              X
            </button>
          </div>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="small muted">{hint}</span> : null}
    </label>
  );
}

export function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      <span>{message}</span>
    </div>
  );
}

export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid four">
      {Array.from({ length: count }, (_, index) => (
        <div className="skeleton" key={index} />
      ))}
    </div>
  );
}

export function StatusBadge({ value }: { value: string }) {
  const urgent = ["urgent", "lost", "cancelled", "banned"].includes(value);
  const positive = ["won", "done", "published", "active"].includes(value);
  return (
    <span className={urgent ? "badge badge-orange" : positive ? "badge badge-blue" : "badge"}>
      {value.replaceAll("_", " ")}
    </span>
  );
}

export function CountMeter({
  label,
  value,
  total,
}: {
  label: string;
  value: number;
  total: number;
}) {
  const percent = total === 0 ? 0 : Math.min(100, Math.round((value / total) * 100));
  return (
    <div className="bar-row">
      <div className="bar-meta">
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function SimpleChart({
  items,
}: {
  items: { label: string; value: number; urgent?: boolean }[];
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  if (items.length === 0)
    return <EmptyState title="No chart data" message="No events in this date range." />;
  return (
    <div className="chart">
      {items.map((item, index) => (
        <div
          className="chart-column"
          key={`${item.label}-${index}`}
          title={`${item.label}: ${item.value}`}
        >
          <div
            className={item.urgent ? "chart-bar orange" : "chart-bar"}
            style={{ height: `${Math.max(3, (item.value / max) * 100)}%` }}
          />
          <span className="chart-label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
