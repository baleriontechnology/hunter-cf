import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import { schema } from "./schema";

export * from "./schema";
export { schema };

export type User = InferSelectModel<typeof schema.user>;
export type NewUser = InferInsertModel<typeof schema.user>;
export type Lead = InferSelectModel<typeof schema.leads>;
export type NewLead = InferInsertModel<typeof schema.leads>;
export type BlogPost = InferSelectModel<typeof schema.blogPosts>;
export type PortfolioItem = InferSelectModel<typeof schema.portfolioItems>;
export type Task = InferSelectModel<typeof schema.tasks>;
export type AuditLog = InferSelectModel<typeof schema.auditLogs>;
