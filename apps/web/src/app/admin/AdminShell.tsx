import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import type { Permission } from "@company/shared";
import { useAuth } from "../AuthContext";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import { initialTheme, applyTheme } from "../theme";
import { DeleteButton } from "../components/ui";
import logoUrl from "../../balerion.jpg";

type NavEntry = {
  label: string;
  to: string;
  end?: boolean;
  permission?: Permission;
  icon: "dashboard" | "leads" | "analytics" | "portfolio" | "blog" | "services" | "testimonials" | "careers" | "case-studies" | "team" | "audit" | "settings";
};

const navGroups: { title: string; items: NavEntry[] }[] = [
  {
    title: "Core",
    items: [
      { label: "Overview", to: "/admin", end: true, icon: "dashboard" },
      { label: "Leads", to: "/admin/leads", permission: "leads.read", icon: "leads" },
      { label: "Analytics", to: "/admin/analytics", permission: "analytics.read", icon: "analytics" },
    ],
  },
  {
    title: "Content",
    items: [
      { label: "Services", to: "/admin/services", permission: "portfolio.write", icon: "services" },
      { label: "Portfolio", to: "/admin/portfolio", permission: "portfolio.write", icon: "portfolio" },
      { label: "Testimonials", to: "/admin/testimonials", permission: "portfolio.write", icon: "testimonials" },
      { label: "Case Studies", to: "/admin/case-studies", permission: "portfolio.write", icon: "case-studies" },
      { label: "Blog", to: "/admin/blog", permission: "blog.write", icon: "blog" },
    ],
  },
  {
    title: "Operations",
    items: [
      { label: "Careers", to: "/admin/careers", permission: "portfolio.write", icon: "careers" },
      { label: "Team", to: "/admin/team", permission: "team.manage", icon: "team" },
    ],
  },
  {
    title: "Governance",
    items: [
      { label: "Audit Log", to: "/admin/audit", permission: "audit.read", icon: "audit" },
      { label: "Settings", to: "/admin/settings", permission: "settings.manage", icon: "settings" },
    ],
  },
];

function NavIcon({ name }: { name: NavEntry["icon"] }) {
  const common = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "dashboard": return <svg {...common}><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>;
    case "leads": return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
    case "analytics": return <svg {...common}><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>;
    case "portfolio": return <svg {...common}><path d="M3 7h18v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/></svg>;
    case "blog": return <svg {...common}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>;
    case "services": return <svg {...common}><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>;
    case "testimonials": return <svg {...common}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>;
    case "careers": return <svg {...common}><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>;
    case "case-studies": return <svg {...common}><path d="M4 4h11l5 5v11H4z"/><path d="M15 4v5h5"/><path d="M8 13h8"/><path d="M8 17h6"/></svg>;
    case "team": return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/></svg>;
    case "audit": return <svg {...common}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m9 15 2 2 4-4"/></svg>;
    case "settings": return <svg {...common}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1 1 0 0 0 .2 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1 1 0 0 0-1.8.2 1 1 0 0 0-.2.6V21a2 2 0 0 1-4 0v-.1a1 1 0 0 0-1.8-.2 1 1 0 0 0-1.8-.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1 1 0 0 0-.2-1.8 1 1 0 0 0-.6-.2H3a2 2 0 0 1 0-4h.1a1 1 0 0 0 .2-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1 1 0 0 0 1.8-.2 1 1 0 0 0 .2-.6V3a2 2 0 0 1 4 0v.1a1 1 0 0 0 1.8.2 1 1 0 0 0 1.8.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1 1 0 0 0 .2 1.8 1 1 0 0 0 .6.2H21a2 2 0 0 1 0 4h-.1a1 1 0 0 0-.5.2z"/></svg>;
  }
}

type SearchEntry = { title: string; meta: string; to: string };
function titleCase(value: string): string { return value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }

export function AdminShell() {
  const { user, phase, can, signOut } = useAuth();
  const { notifyError } = useFeedback();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(initialTheme());
  const [search, setSearch] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const leadsQuery = useQuery({ ...trpc.admin.leads.list.queryOptions({ limit: 100, offset: 0 }), enabled: can("leads.read") });
  const portfolioQuery = useQuery({ ...trpc.admin.portfolio.list.queryOptions({ limit: 100, offset: 0 }), enabled: can("portfolio.write") });
  const blogQuery = useQuery({ ...trpc.admin.blog.list.queryOptions({ limit: 100, offset: 0 }), enabled: can("blog.write") });
  const teamQuery = useQuery({ ...trpc.admin.team.list.queryOptions(), enabled: can("team.manage") });
  const servicesQuery = useQuery({ ...trpc.admin.services.list.queryOptions({ limit: 100, offset: 0 }), enabled: can("portfolio.write") });
  const testimonialsQuery = useQuery({ ...trpc.admin.testimonials.list.queryOptions({ limit: 100, offset: 0 }), enabled: can("portfolio.write") });
  const careersQuery = useQuery({ ...trpc.admin.careers.list.queryOptions({ limit: 100, offset: 0 }), enabled: can("portfolio.write") });
  const caseStudiesQuery = useQuery({ ...trpc.admin.caseStudies.list.queryOptions({ limit: 100, offset: 0 }), enabled: can("portfolio.write") });
  const sessionsQuery = useQuery({ ...trpc.me.sessions.queryOptions(), enabled: accountOpen && phase === "ready" });

  const revokeSession = useMutation({ ...trpc.me.revokeSession.mutationOptions(), onSuccess: () => queryClient.invalidateQueries(trpc.me.sessions.pathFilter()) });
  const revokeOtherSessions = useMutation({ ...trpc.me.revokeOtherSessions.mutationOptions(), onSuccess: () => queryClient.invalidateQueries(trpc.me.sessions.pathFilter()) });

  const results = useMemo<SearchEntry[]>(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    const found: SearchEntry[] = [];
    for (const lead of leadsQuery.data?.items ?? []) { if (`${lead.name} ${lead.email} ${lead.company ?? ""}`.toLowerCase().includes(term)) found.push({ title: lead.name, meta: lead.email, to: `/admin/leads?focus=${lead.id}` }); }
    for (const item of portfolioQuery.data?.items ?? []) { if (`${item.title} ${item.slug}`.toLowerCase().includes(term)) found.push({ title: item.title, meta: item.slug, to: `/admin/portfolio?focus=${item.id}` }); }
    for (const post of blogQuery.data?.items ?? []) { if (`${post.title} ${post.slug}`.toLowerCase().includes(term)) found.push({ title: post.title, meta: post.slug, to: `/admin/blog?focus=${post.id}` }); }
    for (const item of servicesQuery.data?.items ?? []) { if (`${item.title} ${item.slug}`.toLowerCase().includes(term)) found.push({ title: item.title, meta: item.slug, to: `/admin/services?focus=${item.id}` }); }
    for (const item of testimonialsQuery.data?.items ?? []) { if (`${item.clientName} ${item.companyName}`.toLowerCase().includes(term)) found.push({ title: item.clientName, meta: item.companyName || item.source, to: `/admin/testimonials?focus=${item.id}` }); }
    for (const item of careersQuery.data?.items ?? []) { if (`${item.roleTitle} ${item.department}`.toLowerCase().includes(term)) found.push({ title: item.roleTitle, meta: item.department, to: `/admin/careers?focus=${item.id}` }); }
    for (const item of caseStudiesQuery.data?.items ?? []) { if (`${item.title} ${item.clientIndustry} ${item.slug}`.toLowerCase().includes(term)) found.push({ title: item.title, meta: item.clientIndustry, to: `/admin/case-studies?focus=${item.id}` }); }
    for (const member of teamQuery.data?.items ?? []) { if (`${member.name} ${member.email}`.toLowerCase().includes(term)) found.push({ title: member.name, meta: member.email, to: `/admin/team?focus=${member.id}` }); }
    return found.slice(0, 12);
  }, [search, leadsQuery.data, portfolioQuery.data, blogQuery.data, servicesQuery.data, testimonialsQuery.data, careersQuery.data, caseStudiesQuery.data, teamQuery.data]);

  const crumbs = location.pathname.split("/").filter(Boolean).map(titleCase);
  const environment = import.meta.env.MODE === "production" ? "PROD" : "STAGING";

  return (
    <div className="app-shell">
      <aside className={collapsed ? "sidebar collapsed" : "sidebar"}>
        <div className="brand">
          <img src={logoUrl} alt="Balerion Technology logo" className="brand-logo" />
          <span className="brand-copy"><span className="brand-name">Balerion</span><span className="brand-sub">Technology</span></span>
        </div>
        <span className="env-badge">{environment}</span>
        <nav className="nav">
          {navGroups.map((group) => {
            const visible = group.items.filter((item) => !item.permission || can(item.permission));
            if (visible.length === 0) return null;
            return (
              <div className="nav-section" key={group.title}>
                <div className="nav-section-title">{group.title}</div>
                {visible.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")} title={item.label}>
                    <span className="nav-icon"><NavIcon name={item.icon} /></span>
                    <span className="nav-label">{item.label}</span>
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? ">" : "<"}</button>
          <div className="breadcrumb"><strong>{crumbs[0] ?? "Admin"}</strong>{crumbs.slice(1).map((crumb) => (<span key={crumb}> / {crumb}</span>))}</div>
          <span className="shortcut-hint">Ctrl+K / Cmd+K</span>
          <div className="search-wrap">
            <input ref={searchRef} className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search leads, services, portfolio, blog, team" aria-label="Global search" />
            {search.trim() ? (
              <div className="search-results">
                {results.length === 0 ? <div className="empty small">No matches</div> : results.map((result, index) => (
                  <button type="button" className="search-result" key={`${result.to}-${index}`} onClick={() => { setSearch(""); void navigate(result.to); }}>
                    <span>{result.title}</span><span>{result.meta}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <button type="button" className="icon-button" onClick={() => { const next = theme === "dark" ? "light" : "dark"; setTheme(next); applyTheme(next); }} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Dark mode (click to switch to light)" : "Light mode (click to switch to dark)"}>
            {theme === "dark" ? (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>) : (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>)}
          </button>
          <button type="button" className="icon-button" onClick={() => setAccountOpen((value) => !value)} aria-label="Account info">{user?.name?.slice(0, 1).toUpperCase() ?? "U"}</button>
          {accountOpen ? (
            <div className="popover">
              <div className="modal-head"><div><strong>{user?.name ?? "Unknown user"}</strong><div className="card-subtitle">{user?.email}</div></div></div>
              <div className="drawer-body">
                <div className="row" style={{ marginBottom: 12 }}><span className="badge badge-blue">{user?.role}</span><span className={user?.twoFactorEnabled ? "badge badge-green" : "badge badge-orange"}>2FA {user?.twoFactorEnabled ? "on" : "off"}</span></div>
                <div className="divider" />
                <h4 className="card-title">Active sessions</h4>
                <div className="stack" style={{ marginTop: 10 }}>
                  {(sessionsQuery.data ?? []).map((session) => (
                    <div className="row" key={session.id} style={{ alignItems: "center" }}>
                      <div style={{ flex: "1 1 auto" }}><div className="small">{session.current ? "Current session" : "Other session"}</div><div className="small muted mono">{session.id.slice(0, 18)}</div></div>
                      <DeleteButton itemType="session" itemLabel={session.current ? "Current session" : session.id} impactNote="This session will be signed out immediately." disabled={revokeSession.isPending} onDelete={async () => { try { await revokeSession.mutateAsync({ sessionId: session.id }); if (session.current) { await signOut(); void navigate("/admin/login", { replace: true }); } } catch (error) { notifyError(error, "Session revoke failed"); } }} label="Revoke" />
                    </div>
                  ))}
                </div>
                <div className="divider" />
                <div className="row">
                  <DeleteButton itemType="sessions" itemLabel="All other sessions" impactNote="Every session except this one will be signed out." disabled={revokeOtherSessions.isPending} label="Revoke others" onDelete={async () => { try { await revokeOtherSessions.mutateAsync(); } catch (error) { notifyError(error, "Session revoke failed"); } }} />
                  <button type="button" className="btn btn-primary" onClick={async () => { try { await signOut(); void navigate("/admin/login", { replace: true }); } catch (error) { notifyError(error, "Sign out failed"); } }}>Sign out</button>
                </div>
              </div>
            </div>
          ) : null}
        </header>
        <Outlet />
      </div>
    </div>
  );
}
