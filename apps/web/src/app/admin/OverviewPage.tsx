import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { trpc } from "../trpc";
import { formatDate, isoDate } from "../utils";
import {
  CountMeter,
  DashboardCard,
  Drawer,
  SimpleChart,
  SkeletonGrid,
  StatusBadge,
} from "../components/ui";

export function OverviewPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedLead, setSelectedLead] = useState<string | null>(null);
  const range = useMemo(() => ({ from: isoDate(29), to: isoDate(0) }), []);

  const leads = useQuery(trpc.admin.leads.list.queryOptions({ limit: 5, offset: 0 }));
  const followUps = useQuery(trpc.admin.leads.followUps.queryOptions({ limit: 5, offset: 0 }));
  const funnel = useQuery(trpc.admin.analytics.pipelineFunnel.queryOptions(range));
  const traffic = useQuery(trpc.admin.analytics.trafficByDay.queryOptions(range));
  const conversion = useQuery(trpc.admin.analytics.conversionRate.queryOptions(range));
  const detail = useQuery({
    ...trpc.admin.leads.get.queryOptions({ id: selectedLead ?? "" }),
    enabled: Boolean(selectedLead),
  });
  const updateStatus = useMutation(
    trpc.admin.leads.updateStatus.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.admin.leads.pathFilter()),
    }),
  );

  const funnelItems = funnel.data?.items ?? [];
  const totalLeads = funnelItems.reduce((sum, item) => sum + item.count, 0);

  if (leads.isPending || funnel.isPending || traffic.isPending || conversion.isPending) {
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
          <h1 className="page-title">Overview</h1>
          <p className="page-subtitle">Last 30 days across leads, traffic, and conversion.</p>
        </div>
      </div>

      <div className="grid four" style={{ marginBottom: 16 }}>
        <DashboardCard title="New leads" subtitle="In selected range">
          <p className="metric">{totalLeads}</p>
          <p className="metric-note">Across all pipeline stages</p>
        </DashboardCard>
        <DashboardCard title="Pipeline" subtitle="Qualified and won">
          <p className="metric">
            {(funnelItems.find((item) => item.status === "qualified")?.count ?? 0) +
              (funnelItems.find((item) => item.status === "won")?.count ?? 0)}
          </p>
          <p className="metric-note">Qualified to won leads</p>
        </DashboardCard>
        <DashboardCard title="Traffic" subtitle="Page views">
          <p className="metric">{conversion.data?.views ?? 0}</p>
          <p className="metric-note">Page views in range</p>
        </DashboardCard>
        <DashboardCard title="Conversion" subtitle="Submissions per view">
          <p className="metric">{Math.round((conversion.data?.rate ?? 0) * 1000) / 10}%</p>
          <p className="metric-note">{conversion.data?.submissions ?? 0} submissions</p>
        </DashboardCard>
      </div>

      <div className="grid two">
        <DashboardCard title="Pipeline summary" subtitle="Lead status distribution">
          {funnelItems.map((item) => (
            <CountMeter key={item.status} label={item.status} value={item.count} total={totalLeads} />
          ))}
        </DashboardCard>
        <DashboardCard title="Traffic and submissions" subtitle="Daily counts">
          <SimpleChart items={(traffic.data?.items ?? []).map((item) => ({ label: item.date.slice(5), value: Number(item.views) }))} />
        </DashboardCard>
        <DashboardCard title="Recent leads" subtitle="Open a lead for details">
          {leads.data?.items.length ? (
            <table className="table"><thead><tr><th>Name</th><th>Status</th><th>Created</th></tr></thead><tbody>
              {leads.data.items.map((lead) => (
                <tr key={lead.id} onClick={() => setSelectedLead(lead.id)} style={{ cursor: "pointer" }}>
                  <td><strong>{lead.name}</strong><div className="small muted">{lead.company ?? lead.email}</div></td>
                  <td><StatusBadge value={lead.status} /></td>
                  <td className="small muted">{formatDate(lead.createdAt)}</td>
                </tr>
              ))}
            </tbody></table>
          ) : <p className="muted">No leads yet.</p>}
        </DashboardCard>
        <DashboardCard title="Due follow-ups" subtitle="Overdue and upcoming">
          {followUps.data?.items.length ? (
            <div className="stack">
              {followUps.data.items.map((lead) => (
                <div className="row" key={lead.id} style={{ alignItems: "center" }}>
                  <div style={{ flex: "1 1 auto" }}><strong>{lead.name}</strong><div className="small muted">{formatDate(lead.followUpAt)}</div></div>
                  <button type="button" className="btn btn-small" onClick={() => setSelectedLead(lead.id)}>Open</button>
                </div>
              ))}
            </div>
          ) : <p className="muted">No follow-ups are due.</p>}
        </DashboardCard>
        <DashboardCard title="Quick actions" subtitle="Common admin tasks">
          <div className="row">
            {can("portfolio.write") ? <button type="button" className="btn btn-primary" onClick={() => void navigate("/admin/portfolio")}>New portfolio item</button> : null}
            {can("blog.write") ? <button type="button" className="btn" onClick={() => void navigate("/admin/blog")}>New blog post</button> : null}
            <button type="button" className="btn" onClick={() => void navigate("/admin/analytics")}>View analytics</button>
          </div>
        </DashboardCard>
      </div>
      <Drawer open={Boolean(selectedLead)} title={detail.data?.lead.name ?? "Lead detail"} subtitle={detail.data?.lead.email} onClose={() => setSelectedLead(null)}>
        {detail.data ? (
          <div className="stack">
            <div className="row"><StatusBadge value={detail.data.lead.status} /><span className="badge">{detail.data.lead.service ?? "No service"}</span></div>
            {can("leads.write") ? (
              <label className="field"><span className="field-label">Status</span>
                <select className="select" value={detail.data.lead.status} onChange={(event) => void updateStatus.mutateAsync({ id: detail.data!.lead.id, status: event.target.value as never }).catch(() => undefined)}>
                  {["new", "contacted", "qualified", "won", "lost"].map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
              </label>
            ) : null}
            <p>{detail.data.lead.message}</p>
            <div className="divider" />
            <h4 className="card-title">Notes</h4>
            <div className="stack">
              {detail.data.notes.map((note) => (<div key={note.id} className="small"><strong>{formatDate(note.createdAt)}</strong><p className="muted" style={{ margin: 0 }}>{note.body}</p></div>))}
              {detail.data.notes.length === 0 ? <p className="muted">No notes yet.</p> : null}
            </div>
            <div className="divider" />
            <button type="button" className="btn btn-primary" onClick={() => void navigate(`/admin/leads?focus=${detail.data!.lead.id}`)}>Open full record</button>
          </div>
        ) : <div className="skeleton" />}
      </Drawer>
    </div>
  );
}
