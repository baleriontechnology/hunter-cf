import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { serviceUpsertSchema } from "@company/shared";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import { slugify, uploadString } from "../utils";
import { DashboardCard, SkeletonGrid, StatusBadge } from "../components/ui";

type FormState = { id?: string; title: string; slug: string; shortDescription: string; detailedContent: string; icon: string; deliverables: string; startingPrice: number; isActive: boolean };
const empty: FormState = { title: "", slug: "", shortDescription: "", detailedContent: "", icon: "", deliverables: "", startingPrice: 0, isActive: true };

export function ServicesPage() {
  const { notify, notifyError } = useFeedback();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | "active" | "inactive">("all");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<FormState>(empty);
  const [preview, setPreview] = useState("");

  const list = useQuery(trpc.admin.services.list.queryOptions({ limit: 100, offset: 0, search: search || undefined, active: activeFilter === "all" ? undefined : activeFilter === "active" }));
  const detail = useQuery({ ...trpc.admin.services.get.queryOptions({ id: form.id ?? "" }), enabled: Boolean(form.id) && editing });
  const upsert = useMutation(trpc.admin.services.upsert.mutationOptions({ onSuccess: () => qc.invalidateQueries(trpc.admin.services.pathFilter()) }));
  const remove = useMutation(trpc.admin.services.remove.mutationOptions({ onSuccess: () => qc.invalidateQueries(trpc.admin.services.pathFilter()) }));
  const signUpload = useMutation(trpc.admin.media.signUpload.mutationOptions());
  const registerMedia = useMutation(trpc.admin.media.register.mutationOptions());

  useEffect(() => { if (!detail.data) return; const i = detail.data.item; setForm({ id: i.id, title: i.title, slug: i.slug, shortDescription: i.shortDescription, detailedContent: i.detailedContent, icon: i.icon, deliverables: i.deliverables.join(", "), startingPrice: i.startingPrice, isActive: i.isActive }); setPreview(i.icon || ""); }, [detail.data]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((c) => ({ ...c, [k]: v }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = serviceUpsertSchema.safeParse({ ...form, id: form.id || undefined, icon: form.icon || undefined, deliverables: form.deliverables.split(",").map((s) => s.trim()).filter(Boolean) });
    if (!parsed.success) { notify({ tone: "error", title: "Validation failed", message: parsed.error.issues[0]?.message ?? "Check fields." }); return; }
    try { await upsert.mutateAsync(parsed.data); notify({ tone: "success", title: "Service saved", message: "Service is up to date." }); setEditing(false); setForm(empty); setPreview(""); }
    catch (err) { notifyError(err, "Service save failed"); }
  };

  const onUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setPreview(URL.createObjectURL(file));
    try {
      const sig = await signUpload.mutateAsync({ folder: "portfolio" });
      if (sig.cloudName === "mock") { notify({ tone: "info", title: "Mock storage active", message: "Preview is local only." }); return; }
      const fd = new FormData(); fd.set("file", file); fd.set("api_key", sig.apiKey); fd.set("timestamp", String(sig.timestamp)); fd.set("signature", sig.signature); fd.set("folder", sig.folder); fd.set("allowed_formats", sig.allowedFormats);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, { method: "POST", body: fd });
      if (!res.ok) throw new Error("Cloudinary upload failed.");
      const json = await res.json() as Record<string, unknown>;
      const url = uploadString(json.secure_url);
      if (url) { set("icon", url); await registerMedia.mutateAsync({ publicId: uploadString(json.public_id) ?? "", url, format: uploadString(json.format), resourceType: "image", width: typeof json.width === "number" ? json.width : undefined, height: typeof json.height === "number" ? json.height : undefined, bytes: typeof json.bytes === "number" ? json.bytes : undefined, alt: form.title || undefined }); notify({ tone: "success", title: "Icon uploaded", message: "Service icon saved." }); }
    } catch (err) { notifyError(err, "Upload failed"); }
  };

  const startNew = () => { setForm(empty); setPreview(""); setEditing(true); };

  return (
    <div className="page">
      <div className="page-header">
        <div><h1 className="page-title">Services</h1><p className="page-subtitle">Manage service offerings shown on the marketing site.</p></div>
        <div className="page-actions"><button type="button" className="btn btn-primary" onClick={startNew}>New service</button></div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}><div className="card-body compact"><div className="row row-end">
        <label className="field" style={{ margin: 0 }}><span className="field-label">Search</span><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Title or slug" /></label>
        <label className="field" style={{ margin: 0 }}><span className="field-label">Active</span><select className="select" value={activeFilter} onChange={(e) => setActiveFilter(e.target.value as any)}><option value="all">All</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        <div className="field field-auto" style={{ margin: 0 }}><span className="field-label">&nbsp;</span><button type="button" className="btn" onClick={() => { setSearch(""); setActiveFilter("all"); }}>Clear</button></div>
      </div></div></div>

      {editing ? (
        <DashboardCard title={form.id ? "Edit service" : "Create service"} subtitle="Slug must be unique." deleteLabel="editor form" impactNote="Closing discards unsaved changes." onDelete={() => { setEditing(false); setForm(empty); setPreview(""); }} actions={<button type="button" className="btn btn-small" onClick={() => setEditing(false)}>Collapse</button>}>
          <form onSubmit={save}>
            <div className="row">
              <label className="field"><span className="field-label">Title</span><input className="input" required value={form.title} onChange={(e) => { set("title", e.target.value); if (!form.slug) set("slug", slugify(e.target.value)); }} /></label>
              <label className="field"><span className="field-label">Slug</span><input className="input mono" required value={form.slug} onChange={(e) => set("slug", slugify(e.target.value))} /></label>
            </div>
            <label className="field"><span className="field-label">Short description</span><input className="input" required value={form.shortDescription} onChange={(e) => set("shortDescription", e.target.value)} /></label>
            <label className="field"><span className="field-label">Detailed content</span><textarea className="textarea" value={form.detailedContent} onChange={(e) => set("detailedContent", e.target.value)} /></label>
            <div className="row">
              <label className="field"><span className="field-label">Starting price (USD cents or whole)</span><input className="input" type="number" min={0} value={form.startingPrice} onChange={(e) => set("startingPrice", Number(e.target.value))} /></label>
              <label className="field"><span className="field-label">Icon / image</span><input className="input" type="file" accept="image/*" onChange={(e) => void onUpload(e)} /></label>
            </div>
            {preview || form.icon ? <img src={preview || form.icon} alt="Service icon" style={{ maxWidth: 160, border: "1px solid var(--border)" }} /> : null}
            <label className="field"><span className="field-label">Deliverables (comma separated)</span><input className="input" value={form.deliverables} onChange={(e) => set("deliverables", e.target.value)} /></label>
            <label className="checkbox-row"><input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} /><span>Active (visible on marketing site)</span></label>
            <button type="submit" className="btn btn-primary" disabled={upsert.isPending}>{upsert.isPending ? "Saving..." : "Save service"}</button>
          </form>
        </DashboardCard>
      ) : null}

      {list.isPending ? <SkeletonGrid /> : (
        <div className="grid three" style={{ marginTop: 16 }}>
          {(list.data?.items ?? []).map((item) => (
            <DashboardCard key={item.id} title={item.title} subtitle={item.slug} deleteLabel={item.title} impactNote="The service is permanently removed." deleteDisabled={remove.isPending} onDelete={async () => { try { await remove.mutateAsync({ id: item.id }); notify({ tone: "success", title: "Service deleted", message: "Service removed." }); } catch (err) { notifyError(err, "Delete failed"); } }} actions={<button type="button" className="btn btn-small" onClick={() => { setEditing(true); setForm((c) => ({ ...c, id: item.id })); }}>Edit</button>}>
              <div className="stack">
                <div className="row"><StatusBadge value={item.isActive ? "active" : "draft"} /><span className="small muted">From {item.startingPrice}</span></div>
                <p className="small muted" style={{ margin: 0 }}>{item.shortDescription}</p>
              </div>
            </DashboardCard>
          ))}
        </div>
      )}
    </div>
  );
}
