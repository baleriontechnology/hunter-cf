# Balerion Technology — Company Website + Admin Dashboard

Monorepo for the public marketing site and the secure admin dashboard.
Runs entirely on free tiers. See [`agent.md`](./agent.md) for the full plan and
[`OWNER_STEPS.md`](./OWNER_STEPS.md) for the Cloudflare setup you must run.

## Stack

| Layer           | Choice                                                                   |
| --------------- | ------------------------------------------------------------------------ |
| Frontend        | React + React Router + shadcn/ui + Tailwind, built with **Vite+** (`vp`) |
| Hosting         | Cloudflare Workers (one Worker serves static assets + API)               |
| Backend         | Hono + tRPC v11 + Zod + Drizzle ORM                                      |
| Database        | Cloudflare D1                                                            |
| Auth            | Better Auth (email/password, invite-only, mandatory TOTP 2FA)            |
| Media / Email   | Cloudinary / Brevo adapters (Phase 3–4)                                  |
| Package manager | **Bun** workspaces + Turborepo                                           |

## Layout

```
apps/
  api/    Hono + tRPC + Better Auth Worker (wrangler)
  web/    React app (Vite+); dist/ is served by the Worker (placeholder for now)
packages/
  db/     Drizzle schema — single source of truth for tables
  shared/ Zod schemas, roles, permissions, constants
```

## Prerequisites

- [Bun](https://bun.sh) 1.4+
- A Cloudflare account (free) — the owner runs those steps (see `OWNER_STEPS.md`)

## Local development

```bash
bun install

# copy local secrets and fill in values
cp .dev.vars.example apps/api/.dev.vars

# generate + apply the schema to the local D1
bun run db:generate
bun run db:migrate:local

# run the Worker (API + static assets) on http://localhost:8787
bun run dev
```

Quality checks:

```bash
bun run typecheck   # tsc across all packages (turbo)
bun test            # unit tests (bun:test)
```

Seed the first super admin (after `wrangler login`):

```bash
SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD='at-least-12-chars' \
  bun run --filter @company/api seed:sql      # SEED_TARGET=remote for the deployed DB
```

Then log in, enroll TOTP 2FA, and call `me` / `admin.leads.list`.

## Status

- Monorepo, Turborepo, CI and Dependabot scaffolded
- Drizzle schema (20 tables) + generated migrations; applies on local D1
- Better Auth (invite-only, PBKDF2 hasher, admin + 2FA plugins)
- Security middleware (CSP/secure headers, CSRF origin check, CORS allow-list, body cap, best-effort rate limit)
- tRPC `publicProcedure` / `protectedProcedure` (2FA) / `permissionProcedure(perm)`
- Leads: public `submit` (Turnstile + honeypot + hashed IP, duplicate hint, admin email notification) and admin `list` / `get` / `updateStatus` / `addNote` / `assign` / `reply` / `followUps` / `exportCsv`, all audited
- Invite flow: super admin `admin.team.invite` issues a hashed, 24h one-time token; `public.invites.accept` sets the password and creates the credential account
- Seed script, `/health`, dev-only `/__dev/hash-test`, cron maintenance handler
- Email adapter: Brevo in configured environments, console driver locally; mock storage driver locally
- Account lockout/backoff: D1 `login_attempts` counters, failures only, generic 429 after threshold
- Tests: RBAC/permissions, 2FA gating, strict-input rejection, password hashing, token + IP hashing, session authorization, lockout/backoff, lead email/notification/export (`bun test`)

Not started yet: passkeys (awaiting CPU measurements), media/portfolio/blog/team-read/analytics routers, all frontend.

Admin notification emails are read from the `settings` row with key `admin_emails` as a JSON array, e.g. `["owner@example.com"]`.

> **Phase 1 CPU note:** PBKDF2 (100k iterations) measured **~39 ms** locally via
> `/__dev/hash-test`. The remote probe reports `hashMs: 0` because
> `performance.now()` does not advance across the native crypto call, so use
> `wrangler tail`'s request `cpuTime` for the authoritative number. If it exceeds
> the Workers Free ~10 ms CPU budget, lower `PBKDF2_ITERATIONS` (e.g. `25000`) or
> switch to passkey login; TOTP-first does NOT avoid password hashing. Passkeys are domain-bound and their recovery path must not depend on password hashing.
