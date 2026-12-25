import { useState } from "react";
import { useFeedback } from "../FeedbackContext";
import { isoDate } from "../utils";
import { DashboardCard, EmptyState } from "../components/ui";

export function AuditPage() {
  const { notify } = useFeedback();
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [from, setFrom] = useState(isoDate(29));
  const [expanded, setExpanded] = useState<string | null>(null);

  const explainUnavailable = () =>
    notify({
      tone: "info",
      title: "Audit API unavailable",
      message:
        "The dashboard is ready for an audit.read endpoint. No backend query is available yet.",
    });

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Audit Log</h1>
          <p className="page-subtitle">Read-only activity history for super administrators.</p>
        </div>
      </div>
      <DashboardCard title="Filters" subtitle="Actor, action, entity, and date range">
        <div className="row row-end">
          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Actor</span>
            <input
              className="input"
              value={actor}
              onChange={(event) => setActor(event.target.value)}
            />
          </label>
          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Action</span>
            <input
              className="input"
              value={action}
              onChange={(event) => setAction(event.target.value)}
            />
          </label>
          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">Entity</span>
            <input
              className="input"
              value={entity}
              onChange={(event) => setEntity(event.target.value)}
            />
          </label>
          <label className="field" style={{ margin: 0 }}>
            <span className="field-label">From</span>
            <input
              className="input"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <div className="field field-auto" style={{ margin: 0 }}>
            <span className="field-label">&nbsp;</span>
            <button type="button" className="btn btn-primary" onClick={explainUnavailable}>
              Apply filters
            </button>
          </div>
        </div>
      </DashboardCard>

      <div style={{ marginTop: 16 }}>
        <DashboardCard title="Activity" subtitle="Expandable metadata and diff view">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Metadata</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      title="No audit rows available"
                      message="Connect an audit.read query to populate this table."
                    />
                    <button
                      type="button"
                      className="btn btn-small"
                      onClick={() => setExpanded("{}")}
                    >
                      Inspect metadata shape
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {expanded ? <pre className="modal-detail">{expanded}</pre> : null}
        </DashboardCard>
      </div>
    </div>
  );
}
