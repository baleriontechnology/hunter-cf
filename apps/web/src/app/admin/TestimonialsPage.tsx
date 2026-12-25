import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TESTIMONIAL_SOURCES, testimonialUpsertSchema } from "@company/shared";
import type { TestimonialSource } from "@company/shared";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import { uploadString } from "../utils";
import { DashboardCard, SkeletonGrid, StatusBadge } from "../components/ui";

type FormState = { id?: string; clientName: string; clientTitle: string; companyName: string; avatarUrl: string; content: string; rating: number; source: TestimonialSource; isFeatured: boolean };
const empty: FormState = { clientName: "", clientTitle: "", companyName: "", avatarUrl: "", content: "", rating: 5, source: "Direct", isFeatured: false };

export function TestimonialsPage() {
  const { notify, notifyError } = useFeedback();
  const qc = useQueryClient();
  const [source, setSource] = useState<TestimonialSource | "">("");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<FormState>(empty);
  const [preview, setPreview] = useState("");

  const list = useQuery(trpc.admin.testimonials.list.queryOptions({ limit: 100, offset: 0, source: source || undefined }));
  const detail = useQuery({ ...trpc.admin.testimonials.get.queryOptions({ id: form.id ?? "" }), enabled: Boolean(form.id) && editing });
  const upsert = useMutation(trpc.admin.testimonials.upsert.mutationOptions({ onSuccess: () => qc.invalidateQueries(trpc.admin.testimonials.pathFilter()) }));
  const remove = useMutation(trpc.admin.testimonials.remove.mutationOptions({ onSuccess: () => qc.invalidateQueries(trpc.admin.testimonials.pathFilter()) }));
  const signUpload = useMutation(trpc.admin.media.signUpload.mutationOptions());
  const registerMedia = useMutation(trpc.admin.media.register.mutationOptions());

  useEffect(() => { if (!detail.data) return; const i = detail.data.item; setForm({ id: i.id, clientName: i.clientName, clientTitle: i.clientTitle, companyName: i.companyName, avatarUrl: i.avatarUrl, content: i.content, rating: i.rating, source: i.source as TestimonialSource, isFeatured: i.isFeatured }); setPreview(i.avatarUrl || ""); }, [detail.data]);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((c) => ({ ...c, [k]: v }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = testimonialUpsertSchema.safeParse({ ...form, id: form.id || undefined, avatarUrl: form.avatarUrl || undefined });
    if (!parsed.success) { notify({ tone: "error", title: "Validation failed", message: parsed.error.issues[0]?.message ?? "Check fields." }); return; }
    try { await upsert.mutateAsync(parsed.data); notify({ tone: "success", title: "Testimonial saved", message: "Testimonial is up to date." }); setEditing(false); setForm(empty); setPreview(""); } catch (err) { notifyError(err, "Save failed"); }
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
      if (url) { set("avatarUrl", url); await registerMedia.mutateAsync({ publicId: uploadString(json.public_id) ?? "", url, format: uploadString(json.format), resourceType: "image", width: typeof json.width === "number" ? json.width : undefined, height: typeof json.height === "number" ? json.height : undefined, bytes: typeof json.bytes === "number" ? json.bytes : undefined, alt: form.clientName || undefined }); notify({ tone: "success", title: "Avatar uploaded", message: "Avatar saved." }); }
    } catch (err) { notifyError(err, "Upload failed"); }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div><h1 className="page-title">Testimonials</h1><p className="page-subtitle">Client feedback shown on the marketing site.</p></div>
        <div className="page-actions"><button type="button" className="btn btn-primary" onClick={() => { setForm(empty); setPreview(""); setEditing(true); }}>New testimonial</button></div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}><div className="card-body compact"><div className="row row-end">
        <label className="field" style={{ margin: 0 }}><span className="field-label">Source</span><select className="select" value={source} onChange={(e) => setSource(e.target.value as any)}><option value="">All</option>{TESTIMONIAL_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
        <div className="field field-auto" style={{ margin: 0 }}><span className="field-label">&nbsp;</span><button type="button" className="btn" onClick={() => setSource("")}>Clear</button></div>
      </div></div></div>

      {editing ? (
        <DashboardCard title={form.id ? "Edit testimonial" : "Create testimonial"} subtitle="Rating 1-5." deleteLabel="editor form" impactNote="Closing discards unsaved changes." onDelete={() => { setEditing(false); setForm(empty); setPreview(""); }} actions={<button type="button" className="btn btn-small" onClick={() => setEditing(false)}>Collapse</button>}>
          <form onSubmit={save}>
            <div className="row">
              <label className="field"><span className="field-label">Client name</span><input className="input" required value={form.clientName} onChange={(e) => set("clientName", e.target.value)} /></label>
              <label className="field"><span className="field-label">Client title</span><input className="input" value={form.clientTitle} onChange={(e) => set("clientTitle", e.target.value)} /></label>
            </div>
            <div className="row">
              <label className="field"><span className="field-label">Company</span><input className="input" value={form.companyName} onChange={(e) => set("companyName", e.target.value)} /></label>
              <label className="field"><span className="field-label">Source</span><select className="select" value={form.source} onChange={(e) => set("source", e.target.value as TestimonialSource)}>{TESTIMONIAL_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            </div>
            <label className="field"><span className="field-label">Content</span><textarea className="textarea" required value={form.content} onChange={(e) => set("content", e.target.value)} /></label>
            <div className="row">
              <label className="field"><span className="field-label">Rating (1-5)</span><input className="input" type="number" min={1} max={5} value={form.rating} onChange={(e) => set("rating", Number(e.target.value))} /></label>
              <label className="field"><span className="field-label">Avatar</span><input className="input" type="file" accept="image/*" onChange={(e) => void onUpload(e)} /></label>
            </div>
            {preview || form.avatarUrl ? <img src={preview || form.avatarUrl} alt="Avatar preview" style={{ width: 72, height: 72, objectFit: "cover", border: "1px solid var(--border)" }} /> : null}
            <label className="checkbox-row"><input type="checkbox" checked={form.isFeatured} onChange={(e) => set("isFeatured", e.target.checked)} /><span>Featured</span></label>
            <button type="submit" className="btn btn-primary" disabled={upsert.isPending}>{upsert.isPending ? "Saving..." : "Save testimonial"}</button>
          </form>
        </DashboardCard>
      ) : null}

      {list.isPending ? <SkeletonGrid /> : (
        <div className="grid three" style={{ marginTop: 16 }}>
          {(list.data?.items ?? []).map((item) => (
            <DashboardCard key={item.id} title={item.clientName} subtitle={`${item.clientTitle}${item.companyName ? ` · ${item.companyName}` : ""}`} deleteLabel={item.clientName} impactNote="The testimonial is permanently removed." deleteDisabled={remove.isPending} onDelete={async () => { try { await remove.mutateAsync({ id: item.id }); notify({ tone: "success", title: "Testimonial deleted", message: "Removed." }); } catch (err) { notifyError(err, "Delete failed"); } }} actions={<button type="button" className="btn btn-small" onClick={() => { setEditing(true); setForm((c) => ({ ...c, id: item.id })); }}>Edit</button>}>
              <div className="stack">
                <div className="row"><StatusBadge value={item.source.toLowerCase()} /><span className="small muted">{"★".repeat(item.rating)}{"☆".repeat(Math.max(0, 5 - item.rating))}</span>{item.isFeatured ? <span className="badge badge-green">featured</span> : null}</div>
                <p className="small muted" style={{ margin: 0 }}>{item.content}</p>
              </div>
            </DashboardCard>
          ))}
        </div>
      )}
    </div>
  );
}
