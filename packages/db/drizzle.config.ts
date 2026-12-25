import { defineConfig } from "drizzle-kit";

/**
 * Generating migrations needs no live database (dialect: sqlite).
 * `db:migrate:local` / `db:migrate:remote` are applied through Wrangler D1.
 */
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema.ts",
  out: "../../apps/api/migrations",
  strict: true,
  verbose: true,
});
