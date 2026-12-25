import { drizzle } from "drizzle-orm/d1";
import { schema } from "@company/db";
import type { Env } from "./env";

export function createDb(env: Env) {
  return drizzle(env.DB, { schema });
}

export type Db = ReturnType<typeof createDb>;
