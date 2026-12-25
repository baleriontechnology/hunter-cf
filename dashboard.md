# dashboard.md — Balerion Technology Admin Dashboard Specification (`apps/web`)

## 1. Objective & Scope

Build the frontend admin dashboard for **Balerion Technology** under `/admin` in `apps/web`, backed by the existing API/auth/tRPC staging & production contracts.

### Hard Constraints

- **Simplistic, zero-gradient UI:** No linear/radial gradients, no glow blurs, no heavy drop shadows.
- **Color ratio (60 / 30 / 10):**
  - **Midnight Black (60%):** Primary canvas, sidebar, navbar, card surfaces, hairline borders.
  - **Electric Blue (30%):** Active navigation, primary actions, focus states, primary chart series.
  - **Sunset Orange (10%):** Urgent/SLA indicators, `2FA_REQUIRED` / security notices, destructive actions, conversion/peak markers.
- **No inline alert bars / banners:** Never render top/inline alert strips or `window.alert()`. Use a reusable **Feedback Modal** for all errors, warnings, validation messages, and status notices.
- **Card delete + confirmation modal:** Every card across the dashboard must include a **Delete** button, and clicking it must open a **Confirm Delete Modal** before executing deletion.
- **Environment note:** Target runs on `*.workers.dev` without a custom DNS zone; Cloudflare Zone WAF is deferred and must not block dashboard implementation.

---

## 2. Design Tokens & Theme Behavior

Configure semantic CSS variables / Tailwind tokens so dark and light modes share the same flat hierarchy without gradients.

| Token Role      | Dark Mode (Default)         | Light Mode                  | Usage                                         |
| --------------- | --------------------------- | --------------------------- | --------------------------------------------- |
| Canvas BG       | `#0B0D12`                   | `#F6F7FA`                   | Page background                               |
| Chrome BG       | `#10131A`                   | `#FFFFFF`                   | Sidebar & navbar                              |
| Surface Card    | `#141821`                   | `#FFFFFF`                   | Cards, drawers, modals                        |
| Hairline Border | `#1F2633`                   | `#DCE1EA`                   | 1px structural borders                        |
| Primary Text    | `#F1F5F9`                   | `#0F172A`                   | Headings & primary copy                       |
| Muted Text      | `#94A3B8`                   | `#475569`                   | Secondary labels & meta                       |
| Electric Blue   | `#3B82F6` (hover `#2563EB`) | `#2563EB` (hover `#1D4ED8`) | Active states, primary CTAs, primary series   |
| Sunset Orange   | `#F97316` (hover `#EA580C`) | `#EA580C` (hover `#C2410C`) | Destructive buttons, alerts, overdue/SLA tags |

---

## 3. Global Shell (`/admin`)

- **Sidebar (`240px` expanded, `64px` collapsed):**
  - Brand mark + environment badge (`STAGING` / `PROD`).
  - Navigation groups:
    - Core: `Overview` (`/admin`), `Leads` (`/admin/leads`), `Analytics` (`/admin/analytics`)
    - Content: `Portfolio` (`/admin/portfolio`), `Blog` (`/admin/blog`)
    - Operations: `Team` (`/admin/team`)
    - Governance (`super_admin` only): `Audit Log` (`/admin/audit`), `Settings` (`/admin/settings`)
  - Active item uses a flat Electric Blue indicator and subtle tint.
- **Dashboard Navbar (`56px`):**
  - Route breadcrumb + shortcut hint (`Ctrl+K` / `Cmd+K`).
  - Global search input (leads, portfolio items, blog posts, team members).
  - **Theme Toggle** (switches flat dark/light tokens).
  - **Account Info** button (opens popover/drawer showing user name, role, 2FA status, session controls, sign-out).

---

## 4. Shared Modal Contracts (Mandatory)

### A. Feedback Modal (`<FeedbackModal />`)

Replaces all alert bars and inline error banners.

- **Props:** `open`, `tone` (`"info" | "error" | "warning" | "success"`), `title`, `message`, `details?`, `primaryAction?` (e.g., Retry or Go to 2FA Verify), `onClose`.
- **Behavior:** Used for auth failures, `2FA_REQUIRED` redirects/errors, upload errors, export errors, and mutation failures.

### B. Confirm Delete Modal (`<ConfirmDeleteModal />`)

Triggered by every card's **Delete** button before calling any delete/revoke API.

- **Props:** `open`, `itemType`, `itemLabel`, `impactNote`, `isDeleting`, `onConfirm`, `onCancel`.
- **Behavior:** Shows item identifier, irreversible/side-effect note, `Cancel`, and Sunset Orange `Delete` button disabled while pending; closes and triggers `<FeedbackModal />` on error.

### C. Card Delete Rule

- Every card component (Portfolio card, Blog post card, Task card, Member/Invite card, removable Overview widget card, and Drawer/Entity card wrappers) must expose a `Delete` action button.
- Clicking `Delete` **must not** delete immediately; it opens `<ConfirmDeleteModal />`.

---

## 5. Pages & Functional Requirements

### Auth & 2FA (Behind `/admin` Gate)

1. **Login (`/admin/login`):** Email + password form, Turnstile integration slot, submit button, `<FeedbackModal />` on failure.
2. **2FA Enrollment (`/admin/2fa/enroll`):** QR code + copyable secret + 6-digit verification step, followed by backup codes with **Copy All**, **Download `.txt`**, and confirmation acknowledgment.
3. **2FA Verify (`/admin/2fa/verify`):** 6-digit TOTP input + backup code recovery option; handles `2FA_REQUIRED` redirects cleanly without redirect loops.

### Core Admin Pages

4. **Overview (`/admin`):**
   - KPI cards (new leads, pipeline, traffic, conversion) — each card includes a delete/remove control guarded by `<ConfirmDeleteModal />` if removable.
   - Pipeline summary, recent leads preview (opens detail drawer), traffic/submissions chart, quick actions.
5. **Leads (`/admin/leads`):**
   - Filterable table (status, source, date, search) + **CSV export**.
   - Detail drawer: status selector, notes timeline, follow-up date/reminder, email composer, and delete action (`<ConfirmDeleteModal />`).
6. **Portfolio (`/admin/portfolio`):**
   - List/grid of portfolio cards with **Featured** toggle and **Delete** button (`<ConfirmDeleteModal />`).
   - Create/edit form with image upload, preview, metadata, and `<FeedbackModal />` for upload/save errors.
7. **Blog (`/admin/blog`):**
   - Post cards with status filters and **Delete** button (`<ConfirmDeleteModal />`).
   - Markdown editor with live preview, tags input, SEO panel (meta title/description counters + preview), and schedule picker.
8. **Team (`/admin/team`):**
   - Sub-views: Users & Roles, Invites (create/resend/revoke), and Kanban Tasks Board.
   - Every member, invite, and task card includes a **Delete/Revoke** button backed by `<ConfirmDeleteModal />`.
9. **Analytics (`/admin/analytics`):**
   - Date range controls + charts for traffic, conversion, popular pages, and submission trend.

### Super Admin Only

10. **Audit Log (`/admin/audit`):** Read-only filterable audit table with expandable JSON metadata/diff view (restricted to `super_admin`).
11. **Settings (`/admin/settings`):** Workspace, auth/2FA policy, masked integration status, and a static documentation card noting Zone WAF is deferred while on `*.workers.dev` (restricted to `super_admin`).

---

## 6. Guardrails, State & Verification Checklist

- **Session & Error Mapping:** Handle `401`/`UNAUTHORIZED` -> `/admin/login`; handle `2FA_REQUIRED` -> `/admin/2fa/verify` (via `<FeedbackModal />` explanation).
- **States:** Skeleton placeholders for loading, explicit empty states, disabled submit/delete buttons during in-flight requests.
- **Verification before sign-off:**
  - Zero inline alert bars or `window.alert()` calls in `apps/web/src/app/admin` and components.
  - Zero gradient utilities/CSS in admin theme tokens.
  - Every card renders a Delete button wired to `<ConfirmDeleteModal />`.
  - `bun run typecheck` and build pass cleanly.
