import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { LEAD_STATUSES } from "@company/shared";
import type { LeadStatus } from "@company/shared";
import { useAuth } from "../AuthContext";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import { formatDate, isoDate, toUnixSeconds } from "../utils";
import { DashboardCard, Drawer, SkeletonGrid, StatusBadge } from "../components/ui";

export function LeadsPage() {
  const { can } = useAuth();
  const { notify } = useFeedback();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [status, setStatus] = useState<LeadStatus | "">("");
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [from, setFrom] = useState(isoDate(90));
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [exporting, setExporting] = useState(false);

  const listInput = useMemo(
    () => ({
      status: status || undefined,
      search: search.trim() || undefined,
      limit: 50,
      offset,
    }),
    [status, search, offset],
  );
  const list = useQuery(trpc.admin.leads.list.queryOptions(listInput));
  const detail = useQuery({
    ...trpc.admin.leads.get.queryOptions({ id: selected ?? "" }),
    enabled: Boolean(selected),
  });
  const updateStatus = useMutation(
    trpc.admin.leads.updateStatus.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.admin.leads.pathFilter()),
    }),
  );
  const addNote = useMutation(
    trpc.admin.leads.addNote.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.admin.leads.get.pathFilter()),
    }),
  );
  const reply = useMutation(
    trpc.admin.leads.reply.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.admin.leads.get.pathFilter()),
    }),
  );

  useEffect(() => {
    const focus = params.get("focus");
    if (focus) setSelected(focus);
  }, [params]);

  const rows = (list.data?.items ?? []).filter((lead) => {
    if (!source) return true;
    return (lead.service ?? "").toLowerCase().includes(source.toLowerCase());
  });
  const fromMs = from ? new Date(`${from}T00:00:00Z`).getTime() : 0;
  const visibleRows = rows.filter(
    (lead) => !fromMs || new Date(lead.createdAt).getTime() >= fromMs,
  );

  const exportCsv = async () => {
    setExporting(true);
    try {
      const result = await queryClient.fetchQuery(
        trpc.admin.leads.exportCsv.queryOptions({
          status: status || undefined,
          search: search.trim() || undefined,
        }),
      );
      const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `balerion-leads-${isoDate(0)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      notify({
        tone: "success",
        title: "CSV exported",
        message: `${result.count} leads exported.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Export failed.";
      notify({ tone: "error", title: "CSV export failed", message });
    } finally {
      setExporting(false);
    }
  };

  if (list.isPending) {
    return (
      <div className="page">
        <SkeletonGrid />
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Leads</h1>
          <p className="page-subtitle">Filter, inspect, and respond to inbound opportunities.</p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn"
            onClick={() => void exportCsv()}
            disabled={exporting}
          >
            {exporting ? "Exporting..." : "Export CSV"}
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body compact">
          <div className="row">
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Search</span>
              <input
                className="input"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, email, company"
              />
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Status</span>
              <select
                className="select"
                value={status}
                onChange={(event) => setStatus(event.target.value as LeadStatus | "")}
              >
                <option value="">All</option>
                {LEAD_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Source / service</span>
              <input
                className="input"
                value={source}
                onChange={(event) => setSource(event.target.value)}
                placeholder="Service name"
              />
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Created from</span>
              <input
                className="input"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </label>
          </div>
        </div>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Lead</th>
              <th>Service</th>
              <th>Status</th>
              <th>Budget</th>
              <th>Follow-up</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((lead) => (
              <tr key={lead.id} onClick={() => setSelected(lead.id)} style={{ cursor: "pointer" }}>
                <td>
                  <strong>{lead.name}</strong>
                  <div className="small muted">{lead.email}</div>
                </td>
                <td className="small">{lead.service ?? "—"}</td>
                <td>
                  <StatusBadge value={lead.status} />
                </td>
                <td className="small muted">
                  {lead.budgetMin ?? 0} – {lead.budgetMax ?? 0}
                </td>
                <td className="small muted">{formatDate(lead.followUpAt)}</td>
                <td className="small muted">{formatDate(lead.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visibleRows.length === 0 ? (
          <div className="empty">
            <strong>No leads found</strong>
            <span>Adjust filters or export a different range.</span>
          </div>
        ) : null}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn"
          disabled={offset === 0}
          onClick={() => setOffset((value) => Math.max(0, value - 50))}
        >
          Previous
        </button>
        <button
          type="button"
          className="btn"
          disabled={list.data?.nextOffset == null}
          onClick={() => setOffset((value) => value + 50)}
        >
          Next
        </button>
      </div>

      <Drawer
        open={Boolean(selected)}
        title={detail.data?.lead.name ?? "Lead"}
        subtitle={detail.data?.lead.email}
        onClose={() => setSelected(null)}
      >
        {detail.data ? (
          <DashboardCard title="Lead record" subtitle={detail.data.lead.id}>
            <div className="stack">
              <div className="row">
                <StatusBadge value={detail.data.lead.status} />
                <span className="badge">{detail.data.lead.service ?? "No service"}</span>
                {detail.data.lead.duplicateOfId ? (
                  <span className="badge badge-orange">duplicate</span>
                ) : null}
              </div>
              <p style={{ margin: 0 }}>{detail.data.lead.message}</p>
              <p className="small muted">
                {detail.data.lead.phone ?? "No phone"} · {detail.data.lead.company ?? "No company"}
              </p>
              {can("leads.write") ? (
                <label className="field">
                  <span className="field-label">Status</span>
                  <select
                    className="select"
                    value={detail.data.lead.status}
                    onChange={(event) =>
                      void updateStatus.mutateAsync({
                        id: detail.data!.lead.id,
                        status: event.target.value as LeadStatus,
                      })
                    }
                  >
                    {LEAD_STATUSES.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <div className="divider" />
              <h4 className="card-title">Notes timeline</h4>
              {detail.data.notes.map((item) => (
                <div key={item.id} className="small">
                  <strong>{formatDate(item.createdAt)}</strong>
                  <p className="muted" style={{ margin: 0 }}>
                    {item.body}
                  </p>
                </div>
              ))}
              {can("leads.write") ? (
                <div className="stack">
                  <label className="field">
                    <span className="field-label">Add note</span>
                    <textarea
                      className="textarea"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Follow-up date</span>
                    <input
                      className="input"
                      type="date"
                      value={followUpDate}
                      onChange={(event) => setFollowUpDate(event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!note.trim() || addNote.isPending}
                    onClick={async () => {
                      try {
                        await addNote.mutateAsync({
                          id: detail.data!.lead.id,
                          body: note.trim(),
                          followUpAt: toUnixSeconds(followUpDate),
                        });
                        setNote("");
                        setFollowUpDate("");
                      } catch (error) {
                        const message = error instanceof Error ? error.message : "Note failed.";
                        notify({ tone: "error", title: "Note failed", message });
                      }
                    }}
                  >
                    Save note
                  </button>
                </div>
              ) : null}
              <div className="divider" />
              <h4 className="card-title">Email composer</h4>
              {detail.data.emails.map((item) => (
                <div key={item.id} className="small">
                  <strong>{item.subject}</strong>
                  <span
                    className={item.status === "sent" ? "badge badge-blue" : "badge badge-orange"}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
              {can("leads.write") ? (
                <div className="stack">
                  <label className="field">
                    <span className="field-label">Subject</span>
                    <input
                      className="input"
                      value={subject}
                      onChange={(event) => setSubject(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Body</span>
                    <textarea
                      className="textarea"
                      value={body}
                      onChange={(event) => setBody(event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!subject.trim() || !body.trim() || reply.isPending}
                    onClick={async () => {
                      try {
                        await reply.mutateAsync({
                          id: detail.data!.lead.id,
                          subject: subject.trim(),
                          body: body.trim(),
                        });
                        setSubject("");
                        setBody("");
                      } catch (error) {
                        const message = error instanceof Error ? error.message : "Email failed.";
                        notify({ tone: "error", title: "Email failed", message });
                      }
                    }}
                  >
                    Send reply
                  </button>
                </div>
              ) : null}
            </div>
          </DashboardCard>
        ) : (
          <div className="skeleton" />
        )}
      </Drawer>
    </div>
  );
}
