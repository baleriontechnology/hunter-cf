import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_NAV_ITEMS, siteSettingsSchema } from "@company/shared";
import type { SiteSettings } from "@company/shared";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import { uploadString } from "../utils";
import { DashboardCard, SkeletonGrid } from "../components/ui";

const empty: SiteSettings = {
  siteName: "Balerion Technology",
  contactEmail: "",
  supportPhone: "",
  faviconUrl: "",
  navbarLogoUrl: "",
  socialLinks: { linkedin: "", github: "", twitter: "", upwork: "", fiverr: "" },
  seoDefaults: { title: "", description: "", ogImage: "" },
  navItems: [...DEFAULT_NAV_ITEMS],
};

export function SettingsPage() {
  const { notify, notifyError } = useFeedback();
  const qc = useQueryClient();
  const settingsQuery = useQuery(trpc.admin.settings.get.queryOptions());
  const [form, setForm] = useState<SiteSettings>(empty);
  const save = useMutation(trpc.admin.settings.update.mutationOptions({
    onSuccess: () => { void qc.invalidateQueries(trpc.admin.settings.pathFilter()); notify({ tone: "success", title: "Settings saved", message: "Site settings were updated." }); },
    onError: (e) => notifyError(e, "Settings save failed"),
  }));
  const signUpload = useMutation(trpc.admin.media.signUpload.mutationOptions());
  const registerMedia = useMutation(trpc.admin.media.register.mutationOptions());

  useEffect(() => {
    if (settingsQuery.data?.settings) {
      const s = settingsQuery.data.settings;
      setForm({
        siteName: s.siteName || "",
        contactEmail: s.contactEmail || "",
        supportPhone: s.supportPhone || "",
        faviconUrl: s.faviconUrl || "",
        navbarLogoUrl: s.navbarLogoUrl || "",
        socialLinks: { linkedin: s.socialLinks?.linkedin || "", github: s.socialLinks?.github || "", twitter: s.socialLinks?.twitter || "", upwork: s.socialLinks?.upwork || "", fiverr: s.socialLinks?.fiverr || "" },
        seoDefaults: { title: s.seoDefaults?.title || "", description: s.seoDefaults?.description || "", ogImage: s.seoDefaults?.ogImage || "" },
        navItems: (s.navItems && s.navItems.length ? s.navItems : [...DEFAULT_NAV_ITEMS]).map((n, i) => ({ label: n.label, href: n.href, order: n.order ?? i, isActive: n.isActive ?? true })),
      });
    }
  }, [settingsQuery.data]);

  const setField = <K extends keyof SiteSettings>(k: K, v: SiteSettings[K]) => setForm((c) => ({ ...c, [k]: v }));
  const setSocial = (k: keyof SiteSettings["socialLinks"], v: string) => setForm((c) => ({ ...c, socialLinks: { ...c.socialLinks, [k]: v } }));
  const setSeo = (k: keyof SiteSettings["seoDefaults"], v: string) => setForm((c) => ({ ...c, seoDefaults: { ...c.seoDefaults, [k]: v } }));
  const setNav = (i: number, patch: Partial<SiteSettings["navItems"][number]>) => setForm((c) => ({ ...c, navItems: c.navItems.map((n, idx) => idx === i ? { ...n, ...patch } : n) }));

  const uploadAsset = async (e: ChangeEvent<HTMLInputElement>, field: "faviconUrl" | "navbarLogoUrl") => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const sig = await signUpload.mutateAsync({ folder: "portfolio" });
      if (sig.cloudName === "mock") { notify({ tone: "info", title: "Mock storage active", message: "Use a URL in mock mode." }); return; }
      const fd = new FormData();
      fd.set("file", file); fd.set("api_key", sig.apiKey); fd.set("timestamp", String(sig.timestamp)); fd.set("signature", sig.signature); fd.set("folder", sig.folder); fd.set("allowed_formats", sig.allowedFormats);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, { method: "POST", body: fd });
      if (!res.ok) throw new Error("Cloudinary upload failed.");
      const json = await res.json() as Record<string, unknown>;
      const url = uploadString(json.secure_url);
      if (url) {
        setField(field, url);
        await registerMedia.mutateAsync({ publicId: uploadString(json.public_id) ?? "", url, format: uploadString(json.format), resourceType: "image", width: typeof json.width === "number" ? json.width : undefined, height: typeof json.height === "number" ? json.height : undefined, bytes: typeof json.bytes === "number" ? json.bytes : undefined, alt: field === "faviconUrl" ? "Favicon" : "Navbar logo" });
        notify({ tone: "success", title: "Upload complete", message: "Asset URL updated. Save settings to persist." });
      }
    } catch (err) { notifyError(err, "Upload failed"); }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = siteSettingsSchema.safeParse(form);
    if (!parsed.success) { notify({ tone: "error", title: "Validation failed", message: parsed.error.issues[0]?.message ?? "Check settings fields." }); return; }
    save.mutate(parsed.data);
  };

  if (settingsQuery.isPending) return <div className="page"><SkeletonGrid /></div>;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Workspace posture, policy summary, and marketing site settings.</p>
        </div>
      </div>

      <div className="grid two">
        <DashboardCard title="Workspace" subtitle="Balerion Technology">
          <div className="stack">
            <div className="row"><span className="muted">Application</span><strong>Admin Console</strong></div>
            <div className="row"><span className="muted">Runtime</span><strong>Cloudflare Workers</strong></div>
            <div className="row"><span className="muted">Database</span><strong>Cloudflare D1</strong></div>
            <p className="small muted" style={{ margin: 0 }}>Read-only system information.</p>
          </div>
        </DashboardCard>

        <DashboardCard title="Auth and 2FA policy" subtitle="Mandatory TOTP enforcement">
          <div className="stack">
            <div className="row"><span className="muted">Email and password</span><span className="badge badge-blue">enabled</span></div>
            <div className="row"><span className="muted">TOTP second factor</span><span className="badge badge-orange">required</span></div>
            <div className="row"><span className="muted">Invite TTL</span><strong>24 hours</strong></div>
            <div className="row"><span className="muted">Login lockout</span><strong>D1-backed</strong></div>
            <p className="small muted" style={{ margin: 0 }}>Read-only policy summary.</p>
          </div>
        </DashboardCard>

        <DashboardCard title="Integrations" subtitle="Secrets remain in the Worker environment">
          <div className="stack">
            <div className="row"><span className="muted">Cloudinary</span><span className="badge">masked</span></div>
            <div className="row"><span className="muted">Resend</span><span className="badge">masked</span></div>
            <div className="row"><span className="muted">Turnstile</span><span className="badge">masked</span></div>
            <div className="row"><span className="muted">Web Analytics</span><span className="badge badge-orange">owner setup pending</span></div>
            <p className="small muted" style={{ margin: 0 }}>Read-only. No raw secrets exposed.</p>
          </div>
        </DashboardCard>

        <DashboardCard title="Zone WAF deferral" subtitle="Documentation">
          <p className="muted" style={{ margin: 0 }}>
            Cloudflare Zone WAF rules are deferred while the deployment runs on workers.dev without a custom DNS zone.
            Worker-level D1 rate limiting currently protects auth, tRPC, public, analytics, and dev paths.
          </p>
          <div className="divider" />
          <p className="small muted" style={{ margin: 0 }}>Read-only operational note.</p>
        </DashboardCard>
      </div>

      <div style={{ marginTop: 16 }}>
        <form onSubmit={onSubmit} className="stack" style={{ gap: 16 }}>
          <div className="card"><div className="card-head"><div><h3 className="card-title">Site Settings</h3><p className="card-subtitle">Branding, navbar, contact, social links, and SEO defaults used by the marketing site.</p></div></div></div>

          <section className="card"><div className="card-head"><div><h3 className="card-title">Identity & Contact</h3><p className="card-subtitle">Core business identity shown across the site.</p></div></div>
            <div className="card-body"><div className="grid three">
              <label className="field"><span className="field-label">Site name</span><input className="input" value={form.siteName} onChange={(e) => setField("siteName", e.target.value)} /></label>
              <label className="field"><span className="field-label">Contact email</span><input className="input" type="email" value={form.contactEmail} onChange={(e) => setField("contactEmail", e.target.value)} /></label>
              <label className="field"><span className="field-label">Support phone</span><input className="input" value={form.supportPhone} onChange={(e) => setField("supportPhone", e.target.value)} /></label>
            </div></div>
          </section>

          <section className="card"><div className="card-head"><div><h3 className="card-title">Brand Assets</h3><p className="card-subtitle">Compact upload controls with live previews.</p></div></div>
            <div className="card-body"><div className="grid two">
              <div className="stack" style={{ gap: 10 }}>
                <label className="field"><span className="field-label">Favicon URL</span><div style={{ display: "flex", gap: 8, alignItems: "center" }}><input className="input" style={{ flex: 1 }} value={form.faviconUrl || ""} onChange={(e) => setField("faviconUrl", e.target.value)} placeholder="https://..." /><label className="btn" style={{ margin: 0, cursor: "pointer" }}>Upload<input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => void uploadAsset(e, "faviconUrl")} /></label></div></label>
                {form.faviconUrl ? <img src={form.faviconUrl} alt="Favicon preview" style={{ width: 40, height: 40, objectFit: "cover", border: "1px solid var(--border)", borderRadius: 8, background: "#fff" }} /> : <span className="small muted">No favicon set.</span>}
              </div>
              <div className="stack" style={{ gap: 10 }}>
                <label className="field"><span className="field-label">Navbar logo URL</span><div style={{ display: "flex", gap: 8, alignItems: "center" }}><input className="input" style={{ flex: 1 }} value={form.navbarLogoUrl || ""} onChange={(e) => setField("navbarLogoUrl", e.target.value)} placeholder="https://..." /><label className="btn" style={{ margin: 0, cursor: "pointer" }}>Upload<input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => void uploadAsset(e, "navbarLogoUrl")} /></label></div></label>
                {form.navbarLogoUrl ? <img src={form.navbarLogoUrl} alt="Navbar logo preview" style={{ height: 40, maxWidth: 180, objectFit: "contain", border: "1px solid var(--border)", borderRadius: 8, background: "#fff", padding: 4 }} /> : <span className="small muted">No navbar logo set.</span>}
              </div>
            </div></div>
          </section>

          <section className="card"><div className="card-head"><div><h3 className="card-title">Social Links</h3><p className="card-subtitle">Public profile URLs used in footer/contact areas.</p></div></div>
            <div className="card-body"><div className="grid three">
              {(["linkedin","github","twitter","upwork","fiverr"] as const).map((k) => (
                <label className="field" key={k}><span className="field-label" style={{ textTransform: "capitalize" }}>{k}</span><input className="input" value={form.socialLinks[k] || ""} onChange={(e) => setSocial(k, e.target.value)} placeholder="https://..." /></label>
              ))}
            </div></div>
          </section>

          <section className="card"><div className="card-head"><div><h3 className="card-title">SEO Defaults</h3><p className="card-subtitle">Fallback metadata for marketing pages.</p></div></div>
            <div className="card-body"><div className="grid two">
              <div className="stack" style={{ gap: 12 }}>
                <label className="field"><span className="field-label">Default title</span><input className="input" value={form.seoDefaults.title} onChange={(e) => setSeo("title", e.target.value)} /></label>
                <label className="field"><span className="field-label">Default description</span><textarea className="textarea" value={form.seoDefaults.description} onChange={(e) => setSeo("description", e.target.value)} /></label>
                <label className="field"><span className="field-label">OG image URL</span><input className="input" value={form.seoDefaults.ogImage || ""} onChange={(e) => setSeo("ogImage", e.target.value)} placeholder="https://..." /></label>
              </div>
              <div className="panel" style={{ alignSelf: "start" }}>
                <div className="small muted" style={{ marginBottom: 8 }}>Preview</div>
                {form.seoDefaults.ogImage ? <img src={form.seoDefaults.ogImage} alt="OG preview" style={{ width: "100%", maxHeight: 180, objectFit: "cover", border: "1px solid var(--border)", borderRadius: 8, marginBottom: 10 }} /> : null}
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{form.seoDefaults.title || "Site title"}</div>
                <div className="small muted">{form.seoDefaults.description || "Meta description preview will appear here."}</div>
              </div>
            </div></div>
          </section>

          <section className="card"><div className="card-head"><div><h3 className="card-title">Navbar Menu Items</h3><p className="card-subtitle">Control label, path, order, and visibility.</p></div></div>
            <div className="card-body"><div className="stack" style={{ gap: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 90px 90px", gap: 10, alignItems: "center" }} className="small muted">
                <span>Label</span><span>Href</span><span>Order</span><span>Active</span>
              </div>
              {form.navItems.map((item, i) => (
                <div key={`${item.href}-${i}`} style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 90px 90px", gap: 10, alignItems: "center" }}>
                  <input className="input" value={item.label} onChange={(e) => setNav(i, { label: e.target.value })} aria-label={`Nav label ${i + 1}`} />
                  <input className="input" value={item.href} onChange={(e) => setNav(i, { href: e.target.value })} aria-label={`Nav href ${i + 1}`} />
                  <input className="input tabular" type="number" min={0} value={item.order} onChange={(e) => setNav(i, { order: Number(e.target.value) })} aria-label={`Nav order ${i + 1}`} />
                  <label className="checkbox-row" style={{ justifyContent: "flex-start" }}><input type="checkbox" checked={item.isActive} onChange={(e) => setNav(i, { isActive: e.target.checked })} /><span>On</span></label>
                </div>
              ))}
            </div></div>
          </section>

          <div className="card" style={{ position: "sticky", bottom: 12, zIndex: 5, borderColor: "var(--border-strong)" }}>
            <div className="card-body compact">
              <div className="row row-center" style={{ justifyContent: "flex-end", margin: 0 }}>
                <button type="button" className="btn" onClick={() => settingsQuery.data?.settings && setForm({
                  siteName: settingsQuery.data.settings.siteName || "", contactEmail: settingsQuery.data.settings.contactEmail || "", supportPhone: settingsQuery.data.settings.supportPhone || "", faviconUrl: settingsQuery.data.settings.faviconUrl || "", navbarLogoUrl: settingsQuery.data.settings.navbarLogoUrl || "",
                  socialLinks: { linkedin: settingsQuery.data.settings.socialLinks?.linkedin || "", github: settingsQuery.data.settings.socialLinks?.github || "", twitter: settingsQuery.data.settings.socialLinks?.twitter || "", upwork: settingsQuery.data.settings.socialLinks?.upwork || "", fiverr: settingsQuery.data.settings.socialLinks?.fiverr || "" },
                  seoDefaults: { title: settingsQuery.data.settings.seoDefaults?.title || "", description: settingsQuery.data.settings.seoDefaults?.description || "", ogImage: settingsQuery.data.settings.seoDefaults?.ogImage || "" },
                  navItems: (settingsQuery.data.settings.navItems?.length ? settingsQuery.data.settings.navItems : [...DEFAULT_NAV_ITEMS]).map((n, i) => ({ label: n.label, href: n.href, order: n.order ?? i, isActive: n.isActive ?? true })),
                })}>Reset</button>
                <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? "Saving..." : "Save settings"}</button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
