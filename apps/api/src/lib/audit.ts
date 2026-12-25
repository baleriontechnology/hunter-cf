import type { DrizzleD1Database } from "drizzle-orm/d1";
import { schema } from "@company/db";
import { newId } from "./id";

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  diff?: unknown;
  ipHash?: string | null;
  userAgent?: string | null;
}

export type Db = DrizzleD1Database<typeof schema>;

/**
 * Every admin mutation writes exactly one audit row (PLAN.md section 6).
 * The caller is responsible for `await`ing this (or `ctx.waitUntil`).
 */
export async function writeAudit(db: Db, entry: AuditEntry): Promise<void> {
  await db.insert(schema.auditLogs).values({
    id: newId(),
    actorId: entry.actorId,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    diff: entry.diff === undefined ? null : JSON.stringify(entry.diff),
    ipHash: entry.ipHash ?? null,
    userAgent: entry.userAgent ?? null,
    createdAt: new Date(),
  });
}
