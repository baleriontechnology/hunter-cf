# OWNER_STEPS — Cloudflare staging setup

Current staging state:

- Worker: `balerion-technology-staging`
- URL: `https://balerion-technology-staging.baleriontechnology.workers.dev`
- D1: `balerion-staging`
- D1 ID: `17b2620e-2b42-4b8d-944b-f22e82392625`
- Migrations: applied; remote tables are present
- Version deployed: `1d138234-e5b2-40b7-a53c-71fe70565198`
- Secrets: set; verify names with `wrangler secret list --env staging`
- Production: not configured or deployed
- GitHub: not pushed yet
- WAF: deferred; Worker D1-backed rate limiting is active for auth/public/dev endpoints

Run Wrangler from `apps/api` so it uses `apps/api/wrangler.toml`.

> Never paste secret values into chat or commit them.

---

## 1. Set required staging secrets

From the repo root:

```powershell
cd "F:\Balerion Technology\baleriontechnology\apps\api"
```

Generate two independent random values (one for Better Auth, one for IP hashing):

```powershell
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = [byte[]]::new(48)
$rng.GetBytes($bytes)
[Convert]::ToBase64String($bytes)
```

Run this again for the second value, or use another password manager generator.

Cloudflare dashboard → **Turnstile** → add the staging hostname → copy the **Secret Key**.

Then set each secret; Wrangler prompts for the value:

```powershell
bunx wrangler secret put BETTER_AUTH_SECRET --env staging
bunx wrangler secret put TURNSTILE_SECRET --env staging
bunx wrangler secret put IP_HASH_SALT --env staging
```

Verify only the names (values are never printed):

```powershell
bunx wrangler secret list --env staging
```

Expected names:

- `BETTER_AUTH_SECRET`
- `TURNSTILE_SECRET`
- `IP_HASH_SALT`

Redeploy so the Worker version uses the secrets:

```powershell
bunx wrangler deploy --env staging
```

---

## 2. Optional staging secrets

Set these only when Brevo/email or Cloudinary upload is configured:

```powershell
bunx wrangler secret put EMAIL_API_KEY --env staging
bunx wrangler secret put EMAIL_FROM --env staging
bunx wrangler secret put CLOUDINARY_CLOUD_NAME --env staging
bunx wrangler secret put CLOUDINARY_API_KEY --env staging
bunx wrangler secret put CLOUDINARY_API_SECRET --env staging
```

Do not set `PBKDF2_ITERATIONS` unless the measured CPU cost requires it and you explicitly approve changing it. The default remains `100000`.

---

## 3. Seed the first super admin

From the repo root in PowerShell:

```powershell
cd "F:\Balerion Technology\baleriontechnology"
$env:SEED_ADMIN_EMAIL="you@example.com"
$env:SEED_ADMIN_NAME="Super Admin"
$env:SEED_ADMIN_PASSWORD="at-least-12-characters"
$env:SEED_TARGET="remote"
$env:SEED_ENV="staging"
bun run --filter @company/api seed:sql
Remove-Item Env:SEED_ADMIN_EMAIL
Remove-Item Env:SEED_ADMIN_NAME
Remove-Item Env:SEED_ADMIN_PASSWORD
Remove-Item Env:SEED_TARGET
Remove-Item Env:SEED_ENV
```

The seed command is idempotent: it will not overwrite an existing user or password.

---

## 4. Smoke test staging

```powershell
$url = "https://balerion-technology-staging.baleriontechnology.workers.dev"

Invoke-RestMethod "$url/health"
Invoke-RestMethod "$url/__dev/hash-test"
Invoke-WebRequest "$url/sitemap.xml" -UseBasicParsing | Select-Object StatusCode
```

Expected:

- `/health` → `{ ok = True; env = "staging" }`
- `/__dev/hash-test` → `ok = True`, with `hashMs` and `verifyMs`
- `/sitemap.xml` → `200`

Then verify the auth flow:

1. `POST /api/auth/sign-in/email` with the seeded email and password.
2. `GET /api/auth/get-session` returns the user.
3. Enroll TOTP via the two-factor endpoints.
4. `GET /trpc/me.me` returns the user after 2FA enrollment.
5. `GET /trpc/admin.leads.list` succeeds for `super_admin`/`admin`.

---

## 5. Measure real Worker CPU time

In one terminal:

```powershell
cd "F:\Balerion Technology\baleriontechnology\apps\api"
bunx wrangler tail --env staging
```

In another terminal, hit the hash probe a few times:

```powershell
Invoke-RestMethod "https://balerion-technology-staging.baleriontechnology.workers.dev/__dev/hash-test"
```

Read the CPU time from `wrangler tail` and compare it with `hashMs`.

Rule: Workers Free allows about 10 ms CPU/request. Report the numbers before changing `PBKDF2_ITERATIONS`.

---

## 6. Future remote migrations

If migrations are added later:

```powershell
cd "F:\Balerion Technology\baleriontechnology\apps\api"
bunx wrangler d1 migrations apply DB --remote --env staging
```

---

## 7. Production later

Production still needs owner decisions/actions:

- create/configure production D1
- set real production `API_URL` / `WEB_ORIGIN` / custom domain
- set production secrets
- deploy with `--env production`
- add WAF rate-limit rules when a custom domain exists; Worker D1-backed limiting is active for now
- enable Web Analytics
- configure DNS, SPF/DKIM/DMARC, backups
