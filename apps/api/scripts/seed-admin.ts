/**
 * Seed the first super admin.
 *
 * Usage (from repo root):
 *   SEED_ADMIN_EMAIL=you@example.com
 *   SEED_ADMIN_PASSWORD=at-least-12-chars
 *   SEED_TARGET=local
 *   bun run --filter @company/api seed:sql
 *
 * For remote:
 *   SEED_ADMIN_EMAIL=you@example.com
 *   SEED_ADMIN_PASSWORD=at-least-12-chars
 *   SEED_TARGET=remote
 *   SEED_ENV=staging
 *   bun run --filter @company/api seed:sql
 *
 * Idempotent: re-running will not overwrite an existing user or password.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { hashPassword } from "../src/lib/password";

function fail(message: string): never {
  console.error(`\n[seed-admin] ${message}\n`);
  process.exit(1);
}

function sqlEscape(value: string): string {
  return value.replace(/'/g, "''");
}

const email = process.env.SEED_ADMIN_EMAIL;
const password = process.env.SEED_ADMIN_PASSWORD;
const name = process.env.SEED_ADMIN_NAME ?? "Super Admin";
const target = (process.env.SEED_TARGET ?? "local").toLowerCase();
const seedEnv = (process.env.SEED_ENV ?? "").toLowerCase();

if (!email) fail("SEED_ADMIN_EMAIL is required");
if (!password) fail("SEED_ADMIN_PASSWORD is required");
if (password.length < 12) fail("SEED_ADMIN_PASSWORD must be at least 12 characters");
if (target !== "local" && target !== "remote") {
  fail("SEED_TARGET must be 'local' or 'remote'");
}
if (target === "remote" && !seedEnv) {
  fail("SEED_ENV is required when SEED_TARGET=remote (for example: staging)");
}

const id = crypto.randomUUID();
const passwordHash = await hashPassword(password);

const sql = `
INSERT OR IGNORE INTO user
  (id, name, email, email_verified, role, banned, two_factor_enabled, created_at, updated_at)
VALUES
  ('${sqlEscape(id)}', '${sqlEscape(name)}', '${sqlEscape(email)}', 1, 'super_admin', 0, 0, unixepoch(), unixepoch());

INSERT OR IGNORE INTO account
  (id, account_id, provider_id, user_id, password, created_at, updated_at)
SELECT 'cred-' || id, id, 'credential', id, '${sqlEscape(passwordHash)}', unixepoch(), unixepoch()
FROM user WHERE email = '${sqlEscape(email)}';
`;

const file = join(tmpdir(), `balerion-seed-${Date.now()}.sql`);
await Bun.write(file, sql);

console.log(
  `[seed-admin] applying seed to ${target} D1${seedEnv ? ` (${seedEnv})` : ""} (${email}) ...`,
);

try {
  if (target === "remote") {
    await $`wrangler d1 execute DB --remote --env ${seedEnv} --file ${file}`;
  } else {
    await $`wrangler d1 execute DB --local --file ${file}`;
  }
  console.log("[seed-admin] done. Next: log in, then enroll TOTP 2FA.");
} finally {
  await $`rm -f ${file}`.quiet().nothrow();
}
