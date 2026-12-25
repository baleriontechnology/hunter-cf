import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EMPLOYMENT_TYPES, careerUpsertSchema } from "@company/shared";
import type { EmploymentType } from "@company/shared";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import { DashboardCard, SkeletonGrid, StatusBadge } from "../components/ui";

type FormState = { id?: string; roleTitle: string; department: string; location: string; employmentType: EmploymentType; description: string; requirements: string[]; isOpen: boolean };
const empty: FormState = { roleTitle: "", department: "", location: "", employmentType: "Full-Time", description: "", requirements: [""], isOpen: true };

export function CareersPage() {
  const { notify, notifyError } = useFeedback();
  const qc = useQueryClient();
  const [department, setDepartment] = useState("");
  const [employmentType, setEmploymentType] = useState<EmploymentType | "">("");
  const [openFilter, setOpenFilter] = useState<"all" | "open" | "closed">("all");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<FormState>(empty);

  const list = useQuery(trpc.admin.careers.list.queryOptions({
    limit: 100, offset: 0,
    department: department || undefined,
    employmentType: employmentType || undefined,
    isOpen: openFilter === "all" ? undefined : openFilter === "open",
  }));
  const detail = useQuery({ ...trpc.admin.careers.get.queryOptions({ id: form.id ?? "" }), enabled: Boolean(form.id) && editing });
  const upsert = useMutation(trpc.admin.careers.upsert.mutationOptions({ onSuccess: () => qc.invalidateQueries(trpc.admin.careers.pathFilter()) }));
  const remove = useMutation(trpc.admin.careers.remove.mutationOptions({ onSuccess: () => qc.invalidateQueries(trpc.admin.careers.pathFilter()) }));

  useEffect(() => { if (!detail.data) return; const i = detail.data.item; setForm({ id: i.id, roleTitle: i.roleTitle, department: i.department, location: i.location, employmentType: i.employmentType as EmploymentType, description: i.description, requirements: i.requirements.length ? i.requirements : [""], isOpen: i.isOpen }); }, [detail.data]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((c) => ({ ...c, [k]: v }));
  const setReq = (i: number, v: string) => setForm((c) => ({ ...c, requirements: c.requirements.map((r, idx) => idx === i ? v : r) }));
  const addReq = () => setForm((c) => ({ ...c, requirements: [...c.requirements, ""] }));
  const removeReq = (i: number) => setForm((c) => ({ ...c, requirements: c.requirements.filter((_, idx) => idx !== i) }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = careerUpsertSchema.safeParse({ ...form, id: form.id || undefined, requirements: form.requirements.map((r) => r.trim()).filter(Boolean) });
    if (!parsed.success) { notify({ tone: "error", title: "Validation failed", message: parsed.error.issues[0]?.message ?? "Check fields." }); return; }
    try { await upsert.mutateAsync(parsed.data); notify({ tone: "success", title: "Position saved", message: "Career position is up to date." }); setEditing(false); setForm(empty); }
    catch (err) { notifyError(err, "Save failed"); }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div><h1 className="page-title">Careers</h1><p className="page-subtitle">Manage open positions shown on the marketing site.</p></div>
        <div className="page-actions"><button type="button" className="btn btn-primary" onClick={() => { setForm(empty); setEditing(true); }}>New position</button></div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}><div className="card-body compact"><div className="row row-end">
        <label className="field" style={{ margin: 0 }}><span className="field-label">Department</span><input className="input" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="e.g. Engineering" /></label>
        <label className="field" style={{ margin: 0 }}><span className="field-label">Employment type</span><select className="select" value={employmentType} onChange={(e) => setEmploymentType(e.target.value as any)}><option value="">All</option>{EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
        <label className="field" style={{ margin: 0 }}><span className="field-label">Status</span><select className="select" value={openFilter} onChange={(e) => setOpenFilter(e.target.value as any)}><option value="all">All</option><option value="open">Open</option><option value="closed">Closed</option></select></label>
        <div className="field field-auto" style={{ margin: 0 }}><span className="field-label">&nbsp;</span><button type="button" className="btn" onClick={() => { setDepartment(""); setEmploymentType(""); setOpenFilter("all"); }}>Clear</button></div>
      </div></div></div>

      {editing ? (
        <DashboardCard
          title={form.id ? "Edit position" : "Create position"}
          subtitle="Manage role details and requirements."
          deleteLabel={form.id ? form.roleTitle || "position" : undefined}
          impactNote={form.id ? "The position is permanently removed." : undefined}
          onDelete={form.id ? async () => { try { await remove.mutateAsync({ id: form.id! }); notify({ tone: "success", title: "Position deleted", message: "Removed." }); setEditing(false); setForm(empty); } catch (err) { notifyError(err, "Delete failed"); } } : undefined}
          actions={<button type="button" className="btn btn-small" onClick={() => { setEditing(false); setForm(empty); }}>Collapse</button>}
        >
          <form onSubmit={save} className="stack" style={{ gap: 14 }}>
            <div className="row">
              <label className="field"><span className="field-label">Role title</span><input className="input" required value={form.roleTitle} onChange={(e) => set("roleTitle", e.target.value)} /></label>
              <label className="field"><span className="field-label">Department</span><input className="input" required value={form.department} onChange={(e) => set("department", e.target.value)} /></label>
            </div>
            <div className="row row-end">
              <label className="field"><span className="field-label">Location</span><input className="input" required value={form.location} onChange={(e) => set("location", e.target.value)} /></label>
              <label className="field"><span className="field-label">Employment type</span><select className="select" value={form.employmentType} onChange={(e) => set("employmentType", e.target.value as EmploymentType)}>{EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
              <label className="checkbox-row" style={{ paddingBottom: 10, flex: "0 0 auto" }}><input type="checkbox" checked={form.isOpen} onChange={(e) => set("isOpen", e.target.checked)} /><span>Position is open</span></label>
            </div>
            <label className="field"><span className="field-label">Description</span><textarea className="textarea" required value={form.description} onChange={(e) => set("description", e.target.value)} /></label>
            <div className="stack" style={{ gap: 10 }}>
              <div className="row row-center" style={{ justifyContent: "space-between" }}><span className="field-label" style={{ margin: 0 }}>Requirements</span><button type="button" className="btn btn-small" onClick={addReq}>Add requirement</button></div>
              {form.requirements.map((req, i) => (
                <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input className="input" style={{ flex: 1 }} value={req} onChange={(e) => setReq(i, e.target.value)} placeholder={`Requirement ${i + 1}`} />
                  <button type="button" className="btn btn-danger" style={{ paddingLeft: 12, paddingRight: 12 }} disabled={form.requirements.length === 1} onClick={() => removeReq(i)}>Remove</button>
                </div>
              ))}
            </div>
            <div className="row row-center" style={{ marginTop: 4 }}>
              <button type="submit" className="btn btn-primary" disabled={upsert.isPending}>{upsert.isPending ? "Saving..." : "Save position"}</button>
            </div>
          </form>
        </DashboardCard>
      ) : null}

      {list.isPending ? <SkeletonGrid /> : (
        <div className="grid three" style={{ marginTop: 16 }}>
          {(list.data?.items ?? []).map((item) => (
            <DashboardCard key={item.id} title={item.roleTitle} subtitle={`${item.department} · ${item.location}`} deleteLabel={item.roleTitle} impactNote="The position is permanently removed." deleteDisabled={remove.isPending} onDelete={async () => { try { await remove.mutateAsync({ id: item.id }); notify({ tone: "success", title: "Position deleted", message: "Removed." }); } catch (err) { notifyError(err, "Delete failed"); } }} actions={<button type="button" className="btn btn-small" onClick={() => { setEditing(true); setForm((c) => ({ ...c, id: item.id })); }}>Edit</button>}>
              <div className="stack">
                <div className="row"><StatusBadge value={item.isOpen ? "active" : "archived"} /><span className="badge">{item.employmentType}</span></div>
                <p className="small muted" style={{ margin: 0 }}>{item.description.slice(0, 140)}{item.description.length > 140 ? "..." : ""}</p>
              </div>
            </DashboardCard>
          ))}
        </div>
      )}
    </div>
  );
}
