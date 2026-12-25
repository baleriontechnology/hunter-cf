# Postman setup (Balerion API)

## Import

1. Postman → Import → `postman/company-site.postman_collection.json`.
2. Set collection variables:
   - `baseUrl` = `http://localhost:8787` (local wrangler dev) or your deployed Worker URL.
   - `sessionCookie` = the Better Auth session cookie value (see below).
   - `leadId` / `sessionId` / `inviteToken` as needed.

## Auth (cookie-based)

1. Run `Auth (Better Auth) > POST /api/auth/sign-in/email` with a seeded admin.
2. If 2FA is enrolled, complete `POST /api/auth/two-factor/verify-totp` (or backup code).
3. Copy the `Set-Cookie` session cookie from the response into the `sessionCookie` collection variable (or use a Postman environment with cookie jar enabled for the domain).
4. Admin tRPC requests send `Cookie: {{sessionCookie}}`.

## tRPC conventions

- Query (read): `GET {{baseUrl}}/trpc/<procedure>?input=<URL-encoded JSON>` (omit `input` when empty).
- Mutation (write): `POST {{baseUrl}}/trpc/<procedure>` with JSON body `{ "input": { ... } }`.
- Errors follow tRPC shape: `{ "error": { "message": "...", "data": { "code": "UNAUTHORIZED|FORBIDDEN|BAD_REQUEST|NOT_FOUND|..." } } }`.

## Notes

- `public.leads.submit` requires a real Cloudflare Turnstile token; honeypot must be empty.
- `admin.leads.reply` always sends to the stored lead email (recipient not client-controlled), rejects header-newlines, and is per-admin rate-limited.
- CSV export is capped at 1000 rows and formula-injection-safe (`= + - @` prefixed).
- `/__dev/hash-test` is dev-only (404 in production).

## Phase 5 blog/feeds

- `admin.blog.list/get/upsert/remove` (permission: `blog.write`)
- `public.blog.list/bySlug` (published/scheduled<=now only; `bySlug` returns raw markdown, never rendered on Worker)
- `GET /sitemap.xml`, `GET /rss.xml` (published-only, capped, XML-escaped, cache headers)
- `SITE_URL` env (optional) overrides feed/sitemap base URL; defaults to `WEB_ORIGIN`.

## Phase 6 team + tasks

- `admin.team.*` is super_admin-only (`team.manage`): list, invite, updateRole, setEnabled, revokeSessions. Last active super admin cannot be demoted/disabled.
- `admin.tasks.*` requires `tasks.own`: admin/editor/super_admin see all; staff sees/edits/deletes only tasks assigned to them. Task upsert supports `assigneeIds` + optional `leadId`.

## Local scheduled publish (Phase 5)

- Cron runs every 10 minutes and does only the cheap scheduled-post publish query; daily cleanup (sessions/verification/audit/login_lockout rows) runs only in the 03:00 UTC window.
- Trigger local scheduled handler for testing:
  - `cd apps/api && npx wrangler dev --test-scheduled`
  - then call: `curl "http://127.0.0.1:8787/__scheduled?cron=*/10+*+*+*+*"` (or the cron expression from wrangler)
- The scheduled path publishes rows where `status='scheduled'` and `scheduledAt <= now`. No `--remote`, no deploy, no `wrangler secret put`.

## Phase 6 hardening

- `admin.team.*`: role grant/change is super_admin-only. Last active super admin cannot be demoted/disabled; checks use one conditional `UPDATE` for atomicity.
- `admin.team.resetTwoFactor` (super_admin only): deletes the user's 2FA credential and revokes all sessions; audited.
- Invite tokens are stored only as SHA-256 hashes, expire after 24h, and are single-use. `team.list` returns only safe user fields.
- `admin.tasks.*`: admin/super_admin manage all; editor and staff see only assigned tasks. Staff can only update status; editors can fully manage assigned tasks. Assignees must be existing enabled users. Lead contact details are exposed only with `leads.read`.

## Phase 7 analytics

- `public.analytics.track`: events `page_view`/`cta_click` only; allow-listed static routes plus `/blog/<slug>` and `/portfolio/<slug>`; bots ignored; one `daily_stats` aggregate upsert per counted event; no raw rows/cookies. Dedicated 30/min IP rate limit in the Worker.
- `admin.analytics.trafficByDay`, `topPages`, `conversionRate`, `submissionsTrend`, `pipelineFunnel`: require `analytics.read` (admin/super_admin), strict `from`/`to` input capped at 90 days. `lead_submit` counters from `public.leads.submit` are preserved and used in conversion/submissions.
