import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { useSearchParams } from "react-router-dom";
import { blogUpsertSchema, POST_STATUSES } from "@company/shared";
import type { PostStatus } from "@company/shared";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import type { UploadSignature } from "../types";
import { formatDateTime, slugify, toUnixSeconds, uploadString } from "../utils";
import { DashboardCard, StatusBadge } from "../components/ui";

type FormState = {
  id?: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverImageId: string;
  status: PostStatus;
  scheduledAt: string;
  seoTitle: string;
  seoDescription: string;
  canonicalUrl: string;
  ogImageUrl: string;
  tags: string;
};

const emptyForm: FormState = {
  slug: "",
  title: "",
  excerpt: "",
  content: "",
  coverImageId: "",
  status: "draft",
  scheduledAt: "",
  seoTitle: "",
  seoDescription: "",
  canonicalUrl: "",
  ogImageUrl: "",
  tags: "",
};

export function BlogPage() {
  const { notify } = useFeedback();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [status, setStatus] = useState<PostStatus | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState("");
  const list = useQuery(
    trpc.admin.blog.list.queryOptions({
      limit: 100,
      offset: 0,
      status: status || undefined,
      from: from || undefined,
      to: to || undefined,
    }),
  );
  const detail = useQuery({
    ...trpc.admin.blog.get.queryOptions({ id: form.id ?? "" }),
    enabled: Boolean(form.id) && editing,
  });
  const upsert = useMutation(
    trpc.admin.blog.upsert.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.admin.blog.pathFilter()),
    }),
  );
  const remove = useMutation(
    trpc.admin.blog.remove.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.admin.blog.pathFilter()),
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
    const post = detail.data.post;
    setForm({
      id: post.id,
      slug: post.slug,
      title: post.title,
      excerpt: post.excerpt ?? "",
      content: post.content,
      coverImageId: post.coverImageId ?? "",
      status: post.status as PostStatus,
      scheduledAt: post.scheduledAt ? new Date(post.scheduledAt).toISOString().slice(0, 16) : "",
      seoTitle: post.seoTitle ?? "",
      seoDescription: post.seoDescription ?? "",
      canonicalUrl: post.canonicalUrl ?? "",
      ogImageUrl: post.ogImageUrl ?? "",
      tags: detail.data.tags.map((tag) => tag.name).join(", "),
    });
  }, [detail.data]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const uploadInput = useMemo(() => ({ folder: "blog" as const }), []);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const input = blogUpsertSchema.safeParse({
      ...form,
      id: form.id || undefined,
      excerpt: form.excerpt || undefined,
      coverImageId: form.coverImageId || undefined,
      scheduledAt: toUnixSeconds(form.scheduledAt),
      seoTitle: form.seoTitle || undefined,
      seoDescription: form.seoDescription || undefined,
      canonicalUrl: form.canonicalUrl || undefined,
      ogImageUrl: form.ogImageUrl || undefined,
      tags: form.tags
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    });
    if (!input.success) {
      notify({
        tone: "error",
        title: "Validation failed",
        message: "Check the post fields and try again.",
        details: input.error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("\n"),
      });
      return;
    }
    try {
      await upsert.mutateAsync(input.data);
      notify({ tone: "success", title: "Post saved", message: "The blog post is up to date." });
      setEditing(false);
      setForm(emptyForm);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Save failed.";
      notify({ tone: "error", title: "Blog save failed", message });
    }
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    try {
      const signature: UploadSignature = await signUpload.mutateAsync(uploadInput);
      if (signature.cloudName === "mock") {
        notify({ tone: "info", title: "Mock storage active", message: "Preview is local only." });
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

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Blog</h1>
          <p className="page-subtitle">
            Drafts, schedules, SEO metadata, and sanitized Markdown previews.
          </p>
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
            New post
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body compact">
          <div className="row row-end">
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Status</span>
              <select className="select" value={status} onChange={(event) => setStatus(event.target.value as PostStatus | "")}>
                <option value="">All</option>
                {POST_STATUSES.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">From</span>
              <input className="input" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">To</span>
              <input className="input" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </label>
            <div className="field field-auto" style={{ margin: 0 }}>
              <span className="field-label">&nbsp;</span>
              <button type="button" className="btn" onClick={() => { setStatus(""); setFrom(""); setTo(""); }}>Clear</button>
            </div>
          </div>
        </div>
      </div>

      {editing ? (
        <DashboardCard
          title={form.id ? "Edit post" : "Create post"}
          subtitle="Markdown is sanitized before preview rendering."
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
              <span className="field-label">Excerpt</span>
              <input
                className="input"
                value={form.excerpt}
                onChange={(event) => update("excerpt", event.target.value)}
              />
            </label>
            <div className="row">
              <label className="field">
                <span className="field-label">Status</span>
                <select
                  className="select"
                  value={form.status}
                  onChange={(event) => update("status", event.target.value as PostStatus)}
                >
                  {POST_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Schedule at</span>
                <input
                  className="input"
                  type="datetime-local"
                  value={form.scheduledAt}
                  onChange={(event) => update("scheduledAt", event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Tags</span>
                <input
                  className="input"
                  value={form.tags}
                  onChange={(event) => update("tags", event.target.value)}
                />
                <span className="small muted">Comma separated</span>
              </label>
            </div>
            <label className="field">
              <span className="field-label">Cover image</span>
              <input
                className="input"
                type="file"
                accept="image/*"
                onChange={(event) => void upload(event)}
              />
            </label>
            {preview ? (
              <img
                src={preview}
                alt="Cover preview"
                style={{ maxWidth: 320, border: "1px solid var(--border)" }}
              />
            ) : null}
            <div className="grid two">
              <label className="field">
                <span className="field-label">Markdown content</span>
                <textarea
                  className="textarea"
                  style={{ minHeight: 320 }}
                  required
                  value={form.content}
                  onChange={(event) => update("content", event.target.value)}
                />
              </label>
              <div>
                <span className="field-label">Live preview</span>
                <div className="panel markdown">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>
                    {form.content || "Nothing to preview."}
                  </ReactMarkdown>
                </div>
              </div>
            </div>
            <div className="divider" />
            <h3 className="card-title">SEO</h3>
            <label className="field">
              <span className="field-label">Meta title ({form.seoTitle.length}/200)</span>
              <input
                className="input"
                maxLength={200}
                value={form.seoTitle}
                onChange={(event) => update("seoTitle", event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">
                Meta description ({form.seoDescription.length}/320)
              </span>
              <textarea
                className="textarea"
                maxLength={320}
                value={form.seoDescription}
                onChange={(event) => update("seoDescription", event.target.value)}
              />
            </label>
            <div className="row">
              <label className="field">
                <span className="field-label">Canonical URL</span>
                <input
                  className="input"
                  value={form.canonicalUrl}
                  onChange={(event) => update("canonicalUrl", event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">OG image URL</span>
                <input
                  className="input"
                  value={form.ogImageUrl}
                  onChange={(event) => update("ogImageUrl", event.target.value)}
                />
              </label>
            </div>
            <p className="small muted">
              Google preview: {form.seoTitle || form.title || "Untitled"} —{" "}
              {form.seoDescription || form.excerpt || "No description"}
            </p>
            <button type="submit" className="btn btn-primary" disabled={upsert.isPending}>
              {upsert.isPending ? "Saving..." : "Save post"}
            </button>
          </form>
        </DashboardCard>
      ) : null}

      <div className="grid three" style={{ marginTop: 16 }}>
        {(list.data?.items ?? []).map((post) => (
          <DashboardCard
            key={post.id}
            title={post.title}
            subtitle={post.slug}
            deleteLabel={post.title}
            impactNote="The post is permanently removed."
            deleteDisabled={remove.isPending}
            onDelete={async () => {
              try {
                await remove.mutateAsync({ id: post.id });
              } catch (error) {
                const message = error instanceof Error ? error.message : "Delete failed.";
                notify({ tone: "error", title: "Delete failed", message });
              }
            }}
            actions={
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  setEditing(true);
                  setForm((current) => ({ ...current, id: post.id }));
                }}
              >
                Edit
              </button>
            }
          >
            <div className="stack">
              <div className="row">
                <StatusBadge value={post.status} />
                <span className="small muted">
                  {formatDateTime(post.scheduledAt ?? post.publishedAt ?? post.updatedAt)}
                </span>
              </div>
              <p className="small muted" style={{ margin: 0 }}>
                {post.excerpt ?? "No excerpt"}
              </p>
            </div>
          </DashboardCard>
        ))}
      </div>
    </div>
  );
}
