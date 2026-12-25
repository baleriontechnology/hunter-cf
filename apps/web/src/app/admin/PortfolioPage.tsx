import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { portfolioUpsertSchema } from "@company/shared";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import type { UploadSignature } from "../types";
import { slugify, uploadString } from "../utils";
import { DashboardCard, SkeletonGrid, StatusBadge } from "../components/ui";

type FormState = {
  id?: string;
  slug: string;
  title: string;
  summary: string;
  problem: string;
  solution: string;
  result: string;
  techStack: string;
  liveUrl: string;
  repoUrl: string;
  coverImageId: string;
  featured: boolean;
  published: boolean;
  sortOrder: number;
};

const emptyForm: FormState = {
  slug: "",
  title: "",
  summary: "",
  problem: "",
  solution: "",
  result: "",
  techStack: "",
  liveUrl: "",
  repoUrl: "",
  coverImageId: "",
  featured: false,
  published: false,
  sortOrder: 0,
};

export function PortfolioPage() {
  const { notify } = useFeedback();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [preview, setPreview] = useState("");
  const [editing, setEditing] = useState(false);
  const list = useQuery(trpc.admin.portfolio.list.queryOptions({ limit: 100, offset: 0 }));
  const detail = useQuery({
    ...trpc.admin.portfolio.get.queryOptions({ id: form.id ?? "" }),
    enabled: Boolean(form.id) && editing,
  });
  const upsert = useMutation(
    trpc.admin.portfolio.upsert.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.admin.portfolio.pathFilter()),
    }),
  );
  const toggleFeatured = useMutation(
    trpc.admin.portfolio.toggleFeatured.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.admin.portfolio.pathFilter()),
    }),
  );
  const remove = useMutation(
    trpc.admin.portfolio.remove.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.admin.portfolio.pathFilter()),
    }),
  );
  const signUpload = useMutation(trpc.admin.media.signUpload.mutationOptions());
  const registerMedia = useMutation(trpc.admin.media.register.mutationOptions());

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
      slug: item.slug,
      title: item.title,
      summary: item.summary ?? "",
      problem: item.problem ?? "",
      solution: item.solution ?? "",
      result: item.result ?? "",
      techStack: item.techStack.join(", "),
      liveUrl: item.liveUrl ?? "",
      repoUrl: item.repoUrl ?? "",
      coverImageId: item.coverImageId ?? "",
      featured: item.featured,
      published: item.published,
      sortOrder: item.sortOrder,
    });
  }, [detail.data]);

  const uploadInput = useMemo(() => ({ folder: "portfolio" as const }), []);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const input = portfolioUpsertSchema.safeParse({
      ...form,
      id: form.id || undefined,
      summary: form.summary || undefined,
      problem: form.problem || undefined,
      solution: form.solution || undefined,
      result: form.result || undefined,
      liveUrl: form.liveUrl || undefined,
      repoUrl: form.repoUrl || undefined,
      coverImageId: form.coverImageId || undefined,
      techStack: form.techStack
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    });
    if (!input.success) {
      notify({
        tone: "error",
        title: "Validation failed",
        message: "Check the portfolio fields and try again.",
        details: input.error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("\n"),
      });
      return;
    }
    try {
      await upsert.mutateAsync(input.data);
      notify({ tone: "success", title: "Portfolio saved", message: "The item is up to date." });
      setEditing(false);
      setForm(emptyForm);
      setPreview("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Save failed.";
      notify({ tone: "error", title: "Portfolio save failed", message });
    }
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    try {
      const signature: UploadSignature = await signUpload.mutateAsync(uploadInput);
      if (signature.cloudName === "mock") {
        notify({
          tone: "info",
          title: "Mock storage active",
          message: "Preview is local only. Configure Cloudinary to persist the image.",
        });
        return;
      }
      const formData = new FormData();
      formData.set("file", file);
      formData.set("api_key", signature.apiKey);
      formData.set("timestamp", String(signature.timestamp));
      formData.set("signature", signature.signature);
      formData.set("folder", signature.folder);
      formData.set("allowed_formats", signature.allowedFormats);
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`,
        {
          method: "POST",
          body: formData,
        },
      );
      if (!response.ok) throw new Error("Cloudinary upload failed.");
      const uploaded = (await response.json()) as Record<string, unknown>;
      const registered = await registerMedia.mutateAsync({
        publicId: uploadString(uploaded.public_id) ?? "",
        url: uploadString(uploaded.secure_url) ?? "",
        format: uploadString(uploaded.format),
        resourceType: "image",
        width: typeof uploaded.width === "number" ? uploaded.width : undefined,
        height: typeof uploaded.height === "number" ? uploaded.height : undefined,
        bytes: typeof uploaded.bytes === "number" ? uploaded.bytes : undefined,
        alt: form.title || undefined,
      });
      update("coverImageId", registered.id);
      notify({ tone: "success", title: "Image uploaded", message: "Cover image registered." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      notify({ tone: "error", title: "Upload failed", message });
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
          <h1 className="page-title">Portfolio</h1>
          <p className="page-subtitle">Featured work, publication state, and case study content.</p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditing(true);
              setForm(emptyForm);
              setPreview("");
            }}
          >
            New item
          </button>
        </div>
      </div>

      {editing ? (
        <DashboardCard
          title={form.id ? "Edit portfolio item" : "Create portfolio item"}
          subtitle="All fields are validated against the shared schema."
          deleteLabel="editor form"
          impactNote="Closing the editor discards unsaved changes."
          onDelete={() => {
            setEditing(false);
            setForm(emptyForm);
            setPreview("");
          }}
          actions={
            <button type="button" className="btn btn-small" onClick={() => setEditing(false)}>
              Collapse
            </button>
          }
        >
          <form onSubmit={save}>
            <div className="row">
              <label className="field">
                <span className="field-label">Title</span>
                <input
                  className="input"
                  required
                  value={form.title}
                  onChange={(event) => {
                    update("title", event.target.value);
                    if (!form.slug) update("slug", slugify(event.target.value));
                  }}
                />
              </label>
              <label className="field">
                <span className="field-label">Slug</span>
                <input
                  className="input mono"
                  required
                  value={form.slug}
                  onChange={(event) => update("slug", slugify(event.target.value))}
                />
              </label>
            </div>
            <label className="field">
              <span className="field-label">Summary</span>
              <input
                className="input"
                value={form.summary}
                onChange={(event) => update("summary", event.target.value)}
              />
            </label>
            <div className="row">
              <label className="field">
                <span className="field-label">Problem</span>
                <textarea
                  className="textarea"
                  value={form.problem}
                  onChange={(event) => update("problem", event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Solution</span>
                <textarea
                  className="textarea"
                  value={form.solution}
                  onChange={(event) => update("solution", event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Result</span>
                <textarea
                  className="textarea"
                  value={form.result}
                  onChange={(event) => update("result", event.target.value)}
                />
              </label>
            </div>
            <div className="row">
              <label className="field">
                <span className="field-label">Tech stack</span>
                <input
                  className="input"
                  value={form.techStack}
                  onChange={(event) => update("techStack", event.target.value)}
                />
                <span className="small muted">Comma separated</span>
              </label>
              <label className="field">
                <span className="field-label">Live URL</span>
                <input
                  className="input"
                  value={form.liveUrl}
                  onChange={(event) => update("liveUrl", event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Repo URL</span>
                <input
                  className="input"
                  value={form.repoUrl}
                  onChange={(event) => update("repoUrl", event.target.value)}
                />
              </label>
            </div>
            <div className="row">
              <label className="field">
                <span className="field-label">Sort order</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={form.sortOrder}
                  onChange={(event) => update("sortOrder", Number(event.target.value))}
                />
              </label>
              <label className="field">
                <span className="field-label">Cover image</span>
                <input
                  className="input"
                  type="file"
                  accept="image/*"
                  onChange={(event) => void upload(event)}
                />
              </label>
            </div>
            {preview ? (
              <img
                src={preview}
                alt="Cover preview"
                style={{ maxWidth: 320, border: "1px solid var(--border)" }}
              />
            ) : null}
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(event) => update("featured", event.target.checked)}
              />
              Featured
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(event) => update("published", event.target.checked)}
              />
              Published
            </label>
            <button type="submit" className="btn btn-primary" disabled={upsert.isPending}>
              {upsert.isPending ? "Saving..." : "Save item"}
            </button>
          </form>
        </DashboardCard>
      ) : null}

      <div className="grid three" style={{ marginTop: 16 }}>
        {(list.data?.items ?? []).map((item) => (
          <DashboardCard
            key={item.id}
            title={item.title}
            subtitle={item.slug}
            deleteLabel={item.title}
            impactNote="The item is removed and referenced media is marked orphaned."
            deleteDisabled={remove.isPending}
            onDelete={async () => {
              try {
                await remove.mutateAsync({ id: item.id });
              } catch (error) {
                const message = error instanceof Error ? error.message : "Delete failed.";
                notify({ tone: "error", title: "Delete failed", message });
              }
            }}
            actions={
              <>
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() =>
                    void toggleFeatured
                      .mutateAsync({ id: item.id, featured: !item.featured })
                      .catch(() => undefined)
                  }
                >
                  {item.featured ? "Unfeature" : "Feature"}
                </button>
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() => {
                    setEditing(true);
                    setForm((current) => ({ ...current, id: item.id }));
                  }}
                >
                  Edit
                </button>
              </>
            }
          >
            <div className="stack">
              <div className="row">
                <StatusBadge value={item.published ? "published" : "draft"} />
                {item.featured ? <span className="badge badge-blue">featured</span> : null}
              </div>
              <p className="small muted" style={{ margin: 0 }}>
                {item.summary ?? "No summary"}
              </p>
              <div className="small muted">{(item.techStack ?? []).join(" · ")}</div>
            </div>
          </DashboardCard>
        ))}
      </div>
      {(list.data?.items.length ?? 0) === 0 ? (
        <DashboardCard
          title="No portfolio items"
          subtitle="Add a case study to get started."
          deleteLabel="empty portfolio state"
          impactNote="This removes the empty-state card."
          onDelete={() => undefined}
        >
          <p className="muted">Create your first item using the button above.</p>
        </DashboardCard>
      ) : null}
    </div>
  );
}
