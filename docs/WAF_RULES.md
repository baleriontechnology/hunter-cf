# Cloudflare WAF rules (owner action)

Worker D1-backed rate limiting now protects these paths without WAF. Create Cloudflare WAF rate-limiting rules when a custom domain/zone exists:

1. **Auth endpoints** (`/api/auth/*`)
   - Limit: ~30 requests / minute / IP (tune after launch)
   - Action: block or managed challenge
   - Covers sign-in, 2FA verify, password reset flows

2. **Public tRPC mutations** (`/trpc/public.*`)
   - Limit: ~10 requests / minute / IP (tighter for lead submit / invite accept)
   - Action: block or managed challenge
   - Covers `public.leads.submit` and `public.invites.accept`

Notes:

- Keep Turnstile on the lead form even with WAF rules.
- Do not rate-limit static assets (`/assets/*`) or normal page loads.
- After rules are created, verify with a staged burst test and confirm legit users are not blocked.
- Record the final rule names/thresholds here when configured.
