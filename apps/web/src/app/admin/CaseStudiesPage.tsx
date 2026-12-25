import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { caseStudyUpsertSchema } from "@company/shared";
import type { CaseStudyMetric } from "@company/shared";
import { useFeedback } from "../FeedbackContext";
import { formatDate, slugify } from "../utils";
import { trpc } from "../trpc";
import { DashboardCard, SkeletonGrid } from "../components/ui";

type FormState = {
  id?: string;
  title: string;
  slug: string;
  clientIndustry: string;
  challenge: string;
  solution: string;
  architectureDetails: string;
  metrics: CaseStudyMetric[];
  testimonialRef: string;
};

const empty: FormState = {
  title: "",
  slug: "",
  clientIndustry: "",
  challenge: "",
  solution: "",
  architectureDetails: "",
  metrics: [{ label: "", value: "" }],
  testimonialRef: "",
};

export function CaseStudiesPage() {
  const { notify, notifyError } = useFeedback();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const [industry, setIndustry] = useState("");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<FormState>(empty);

  const list = useQuery(trpc.admin.caseStudies.list.queryOptions({
    limit: 100,
    offset: 0,
    search: search || undefined,
    clientIndustry: industry || undefined,
  }));
  const testimonials = useQuery(trpc.admin.testimonials.list.queryOptions({ limit: 100, offset: 0 }));
  const detail = useQuery({
    ...trpc.admin.caseStudies.get.queryOptions({ id: form.id ?? "" }),
    enabled: Boolean(form.id) && editing,
  });
  const upsert = useMutation(trpc.admin.caseStudies.upsert.mutationOptions({
    onSuccess: () => queryClient.invalidateQueries(trpc.admin.caseStudies.pathFilter()),
  }));
  const remove = useMutation(trpc.admin.caseStudies.remove.mutationOptions({
    onSuccess: () => queryClient.invalidateQueries(trpc.admin.caseStudies.pathFilter()),
  }));

  const focus = params.get("focus");
  useEffect(() => {
    if (focus) {
      setEditing(true);
      setForm((current) => ({ ...current, id: focus }));
    }
  }, [focus]);

  useEffect(() => {
    if (!detail.data) return;
    const item = detail.data.item;
    setForm({
      id: item.id,
      title: item.title,
      slug: item.slug,
      clientIndustry: item.clientIndustry,
      challenge: item.challenge,
      solution: item.solution,
      architectureDetails: item.architectureDetails,
      metrics: item.metrics.length ? item.metrics : [{ label: "", value: "" }],
      testimonialRef: item.testimonialRef ?? "",
    });
  }, [detail.data]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }));
  const setTitle = (value: string) => setForm((current) => ({
    ...current,
    title: value,
    slug: !current.slug || current.slug === slugify(current.title) ? slugify(value) : current.slug,
  }));
  const setMetric = (index: number, key: keyof CaseStudyMetric, value: string) => setForm((current) => ({
    ...current,
    metrics: current.metrics.map((metric, i) => (i === index ? { ...metric, [key]: value } : metric)),
  }));
  const addMetric = () => setForm((current) => ({ ...current, metrics: [...current.metrics, { label: "", value: "" }] }));
  const removeMetric = (index: number) => setForm((current) => ({
    ...current,
    metrics: current.metrics.filter((_, i) => i !== index),
  }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = caseStudyUpsertSchema.safeParse({
      ...form,
      id: form.id || undefined,
      metrics: form.metrics
        .map((metric) => ({ label: metric.label.trim(), value: metric.value.trim() }))
        .filter((metric) => metric.label && metric.value),
      testimonialRef: form.testimonialRef || null,
    });
    if (!parsed.success) {
      notify({ tone: "error", title: "Validation failed", message: parsed.error.issues[0]?.message ?? "Check fields." });
      return;
    }
    try {
      await upsert.mutateAsync(parsed.data);
      notify({ tone: "success", title: "Case study saved", message: "Case study is up to date." });
      setEditing(false);
      setForm(empty);
    } catch (error) {
      notifyError(error, "Save failed");
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Case Studies</h1>
          <p className="page-subtitle">Client challenges, delivered solutions, architecture notes, and outcome metrics.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={() => { setForm(empty); setEditing(true); }}>New case study</button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body compact">
          <div className="row row-end">
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Search</span>
              <input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Title or industry" />
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Client industry</span>
              <input className="input" value={industry} onChange={(event) => setIndustry(event.target.value)} placeholder="e.g. Fintech" />
            </label>
            <div className="field field-auto" style={{ margin: 0 }}>
              <span className="field-label">&nbsp;</span>
              <button type="button" className="btn" onClick={() => { setSearch(""); setIndustry(""); }}>Clear</button>
            </div>
          </div>
        </div>
      </div>

      {editing ? (
        <DashboardCard
          title={form.id ? "Edit case study" : "Create case study"}
          subtitle="Manage the story, architecture, and measurable results."
          deleteLabel={form.id ? form.title || "case study" : undefined}
          impactNote={form.id ? "The case study is permanently removed." : undefined}
          onDelete={form.id ? async () => {
            try {
              await remove.mutateAsync({ id: form.id! });
              notify({ tone: "success", title: "Case study deleted", message: "Removed." });
              setEditing(false);
              setForm(empty);
            } catch (error) {
              notifyError(error, "Delete failed");
            }
          } : undefined}
          actions={<button type="button" className="btn btn-small" onClick={() => { setEditing(false); setForm(empty); }}>Collapse</button>}
        >
          <form onSubmit={save} className="stack" style={{ gap: 14 }}>
            <div className="row">
              <label className="field"><span className="field-label">Title</span><input className="input" required value={form.title} onChange={(event) => setTitle(event.target.value)} /></label>
              <label className="field"><span className="field-label">Slug</span><input className="input" required value={form.slug} onChange={(event) => set("slug", event.target.value)} /></label>
            </div>
            <div className="row row-end">
              <label className="field"><span className="field-label">Client industry</span><input className="input" required value={form.clientIndustry} onChange={(event) => set("clientIndustry", event.target.value)} /></label>
              <label className="field"><span className="field-label">Related testimonial</span>
                <select className="select" value={form.testimonialRef} onChange={(event) => set("testimonialRef", event.target.value)}>
                  <option value="">None</option>
                  {(testimonials.data?.items ?? []).map((testimonial) => (
                    <option key={testimonial.id} value={testimonial.id}>{testimonial.clientName}{testimonial.companyName ? ` · ${testimonial.companyName}` : ""}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field"><span className="field-label">Challenge</span><textarea className="textarea" required value={form.challenge} onChange={(event) => set("challenge", event.target.value)} /></label>
            <label className="field"><span className="field-label">Solution</span><textarea className="textarea" required value={form.solution} onChange={(event) => set("solution", event.target.value)} /></label>
            <label className="field"><span className="field-label">Architecture details</span><textarea className="textarea" value={form.architectureDetails} onChange={(event) => set("architectureDetails", event.target.value)} /></label>
            <div className="stack" style={{ gap: 10 }}>
              <div className="row row-center" style={{ justifyContent: "space-between" }}>
                <span className="field-label" style={{ margin: 0 }}>Metrics</span>
                <button type="button" className="btn btn-small" onClick={addMetric}>Add metric</button>
              </div>
              {form.metrics.map((metric, index) => (
                <div key={index} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 88px", gap: 8, alignItems: "center" }}>
                  <input className="input" value={metric.label} onChange={(event) => setMetric(index, "label", event.target.value)} placeholder="Label (e.g. Page load time)" />
                  <input className="input" value={metric.value} onChange={(event) => setMetric(index, "value", event.target.value)} placeholder="Value (e.g. -62%)" />
                  <button type="button" className="btn btn-danger" style={{ paddingLeft: 12, paddingRight: 12 }} disabled={form.metrics.length === 1} onClick={() => removeMetric(index)}>Remove</button>
                </div>
              ))}
            </div>
            <div className="row row-center" style={{ marginTop: 4 }}>
              <button type="submit" className="btn btn-primary" disabled={upsert.isPending}>{upsert.isPending ? "Saving..." : "Save case study"}</button>
            </div>
          </form>
        </DashboardCard>
      ) : null}

      {list.isPending ? <SkeletonGrid /> : (
        <div className="grid two" style={{ marginTop: 16 }}>
          {(list.data?.items ?? []).map((item) => (
            <DashboardCard
              key={item.id}
              title={item.title}
              subtitle={`${item.clientIndustry} · ${item.slug}`}
              deleteLabel={item.title}
              impactNote="The case study is permanently removed."
              deleteDisabled={remove.isPending}
              onDelete={async () => {
                try {
                  await remove.mutateAsync({ id: item.id });
                  notify({ tone: "success", title: "Case study deleted", message: "Removed." });
                } catch (error) {
                  notifyError(error, "Delete failed");
                }
              }}
              actions={<button type="button" className="btn btn-small" onClick={() => { setEditing(true); setForm((current) => ({ ...current, id: item.id })); }}>Edit</button>}
            >
              <div className="stack" style={{ gap: 10 }}>
                <p className="small muted" style={{ margin: 0 }}>{item.challenge.slice(0, 160)}{item.challenge.length > 160 ? "..." : ""}</p>
                <div className="row row-center" style={{ gap: 6 }}>
                  {item.metrics.slice(0, 4).map((metric) => <span className="badge" key={`${metric.label}-${metric.value}`}>{metric.label}: {metric.value}</span>)}
                </div>
                <div className="small muted">Created {formatDate(item.createdAt)}</div>
              </div>
            </DashboardCard>
          ))}
        </div>
      )}
    </div>
  );
}
