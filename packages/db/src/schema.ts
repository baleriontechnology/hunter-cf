import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * Single source of truth for every table (PLAN.md section 8).
 * Timestamps are Unix seconds via Drizzle `mode: "timestamp"`.
 * Every column used for filtering, sorting or joining is indexed.
 */

const now = () => new Date();

/* ------------------------------- Auth ---------------------------------- */
/* Shapes match Better Auth's expected models (drizzle adapter). */

export const user = sqliteTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    image: text("image"),
    // admin plugin
    role: text("role").notNull().default("staff"),
    banned: integer("banned", { mode: "boolean" }).notNull().default(false),
    banReason: text("ban_reason"),
    banExpires: integer("ban_expires", { mode: "timestamp" }),
    // twoFactor plugin
    twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("idx_user_email").on(t.email), index("idx_user_role").on(t.role)],
);

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    token: text("token").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    impersonatedBy: text("impersonated_by"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex("idx_session_token").on(t.token),
    index("idx_session_user").on(t.userId),
    index("idx_session_user_updated").on(t.userId, t.updatedAt),
    index("idx_session_expires").on(t.expiresAt),
  ],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp",
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    index("idx_account_user").on(t.userId),
    uniqueIndex("idx_account_provider").on(t.providerId, t.accountId),
  ],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    index("idx_verification_identifier").on(t.identifier),
    index("idx_verification_expires").on(t.expiresAt),
  ],
);

export const loginAttempts = sqliteTable(
  "login_attempts",
  {
    key: text("key").primaryKey(),
    failureCount: integer("failure_count").notNull().default(0),
    firstFailedAt: integer("first_failed_at", { mode: "timestamp" }).notNull(),
    lastFailedAt: integer("last_failed_at", { mode: "timestamp" }).notNull(),
    lockedUntil: integer("locked_until", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [index("idx_login_attempts_locked_until").on(t.lockedUntil)],
);

export const rateLimits = sqliteTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    windowStartMs: integer("window_start_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [index("idx_rate_limits_window_start").on(t.windowStartMs)],
);

export const twoFactor = sqliteTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: integer("verified", { mode: "boolean" }).notNull().default(false),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: integer("locked_until", { mode: "timestamp" }),
  },
  (t) => [index("idx_two_factor_user").on(t.userId)],
);

/* ------------------------------ Content -------------------------------- */

export const media = sqliteTable(
  "media",
  {
    id: text("id").primaryKey(),
    provider: text("provider").notNull().default("cloudinary"),
    publicId: text("public_id").notNull(),
    url: text("url").notNull(),
    format: text("format"),
    resourceType: text("resource_type"),
    width: integer("width"),
    height: integer("height"),
    bytes: integer("bytes"),
    folder: text("folder"),
    alt: text("alt"),
    orphaned: integer("orphaned", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex("idx_media_public_id").on(t.provider, t.publicId),
    index("idx_media_created").on(t.createdAt),
  ],
);

export const portfolioItems = sqliteTable(
  "portfolio_items",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    problem: text("problem"),
    solution: text("solution"),
    result: text("result"),
    techStack: text("tech_stack", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    liveUrl: text("live_url"),
    repoUrl: text("repo_url"),
    coverImageId: text("cover_image_id").references(() => media.id, {
      onDelete: "set null",
    }),
    featured: integer("featured", { mode: "boolean" }).notNull().default(false),
    published: integer("published", { mode: "boolean" }).notNull().default(false),
    publishedAt: integer("published_at", { mode: "timestamp" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex("idx_portfolio_slug").on(t.slug),
    index("idx_portfolio_published").on(t.published),
    index("idx_portfolio_featured").on(t.featured),
    index("idx_portfolio_sort").on(t.sortOrder),
  ],
);

export const portfolioImages = sqliteTable(
  "portfolio_images",
  {
    id: text("id").primaryKey(),
    portfolioItemId: text("portfolio_item_id")
      .notNull()
      .references(() => portfolioItems.id, { onDelete: "cascade" }),
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    index("idx_portfolio_images_item").on(t.portfolioItemId, t.sortOrder),
    index("idx_portfolio_images_media").on(t.mediaId),
  ],
);

export const blogPosts = sqliteTable(
  "blog_posts",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    excerpt: text("excerpt"),
    content: text("content").notNull(),
    coverImageId: text("cover_image_id").references(() => media.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("draft"),
    scheduledAt: integer("scheduled_at", { mode: "timestamp" }),
    publishedAt: integer("published_at", { mode: "timestamp" }),
    readingTimeMinutes: integer("reading_time_minutes"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    canonicalUrl: text("canonical_url"),
    ogImageUrl: text("og_image_url"),
    authorId: text("author_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    uniqueIndex("idx_blog_slug").on(t.slug),
    index("idx_blog_status").on(t.status),
    index("idx_blog_published").on(t.publishedAt),
    index("idx_blog_scheduled").on(t.scheduledAt),
  ],
);

export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("idx_tags_slug").on(t.slug)],
);

export const postTags = sqliteTable(
  "post_tags",
  {
    postId: text("post_id")
      .notNull()
      .references(() => blogPosts.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.tagId] }), index("idx_post_tags_tag").on(t.tagId)],
);

/* -------------------------------- CRM ---------------------------------- */

export const leads = sqliteTable(
  "leads",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    company: text("company"),
    service: text("service"),
    budgetMin: integer("budget_min"),
    budgetMax: integer("budget_max"),
    message: text("message").notNull(),
    status: text("status").notNull().default("new"),
    source: text("source"),
    assignedToId: text("assigned_to_id").references(() => user.id, {
      onDelete: "set null",
    }),
    followUpAt: integer("follow_up_at", { mode: "timestamp" }),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    duplicateOfId: text("duplicate_of_id"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    index("idx_leads_email").on(t.email),
    index("idx_leads_email_created").on(t.email, t.createdAt),
    index("idx_leads_status").on(t.status),
    index("idx_leads_status_created").on(t.status, t.createdAt),
    index("idx_leads_budget_min").on(t.budgetMin),
    index("idx_leads_budget_max").on(t.budgetMax),
    index("idx_leads_created").on(t.createdAt),
    index("idx_leads_assigned").on(t.assignedToId),
    index("idx_leads_followup").on(t.followUpAt),
  ],
);

export const leadNotes = sqliteTable(
  "lead_notes",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    authorId: text("author_id").references(() => user.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [index("idx_lead_notes_lead").on(t.leadId, t.createdAt)],
);

export const leadEmails = sqliteTable(
  "lead_emails",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    toEmail: text("to_email").notNull(),
    subject: text("subject").notNull(),
    bodyText: text("body_text"),
    bodyHtml: text("body_html"),
    provider: text("provider"),
    providerMessageId: text("provider_message_id"),
    status: text("status").notNull().default("queued"),
    sentById: text("sent_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [index("idx_lead_emails_lead").on(t.leadId, t.createdAt)],
);

/* -------------------------------- Team --------------------------------- */

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").notNull().default("todo"),
    priority: text("priority").notNull().default("medium"),
    dueAt: integer("due_at", { mode: "timestamp" }),
    leadId: text("lead_id").references(() => leads.id, {
      onDelete: "set null",
    }),
    createdById: text("created_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    index("idx_tasks_status").on(t.status),
    index("idx_tasks_lead").on(t.leadId),
    index("idx_tasks_due").on(t.dueAt),
  ],
);

export const taskAssignees = sqliteTable(
  "task_assignees",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.taskId, t.userId] }),
    index("idx_task_assignees_user").on(t.userId),
  ],
);

/* --------------------------------- CMS --------------------------------- */

export const siteSettings = sqliteTable("site_settings", {
  id: text("id").primaryKey(),
  siteName: text("site_name").notNull().default("Balerion Technology"),
  contactEmail: text("contact_email").notNull().default(""),
  supportPhone: text("support_phone").notNull().default(""),
  faviconUrl: text("favicon_url").notNull().default(""),
  navbarLogoUrl: text("navbar_logo_url").notNull().default(""),
  socialLinks: text("social_links").notNull().default("{}"),
  seoDefaults: text("seo_defaults").notNull().default("{}"),
  navItems: text("nav_items").notNull().default("[]"),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  updatedById: text("updated_by_id").references(() => user.id, { onDelete: "set null" }),
});

export const services = sqliteTable(
  "services",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    shortDescription: text("short_description").notNull(),
    detailedContent: text("detailed_content").notNull().default(""),
    icon: text("icon").notNull().default(""),
    deliverables: text("deliverables").notNull().default("[]"),
    startingPrice: integer("starting_price").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("idx_services_slug").on(t.slug), index("idx_services_active").on(t.isActive)],
);

export const testimonials = sqliteTable(
  "testimonials",
  {
    id: text("id").primaryKey(),
    clientName: text("client_name").notNull(),
    clientTitle: text("client_title").notNull().default(""),
    companyName: text("company_name").notNull().default(""),
    avatarUrl: text("avatar_url").notNull().default(""),
    content: text("content").notNull(),
    rating: integer("rating").notNull().default(5),
    source: text("source").notNull().default("Direct"),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [index("idx_testimonials_source").on(t.source), index("idx_testimonials_featured").on(t.isFeatured)],
);

export const careers = sqliteTable(
  "careers",
  {
    id: text("id").primaryKey(),
    roleTitle: text("role_title").notNull(),
    department: text("department").notNull(),
    location: text("location").notNull(),
    employmentType: text("employment_type").notNull().default("Full-Time"),
    description: text("description").notNull(),
    requirements: text("requirements").notNull().default("[]"),
    isOpen: integer("is_open", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [index("idx_careers_open").on(t.isOpen), index("idx_careers_dept").on(t.department), index("idx_careers_type").on(t.employmentType)],
);

export const caseStudies = sqliteTable(
  "case_studies",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    clientIndustry: text("client_industry").notNull(),
    challenge: text("challenge").notNull(),
    solution: text("solution").notNull(),
    architectureDetails: text("architecture_details").notNull().default(""),
    metrics: text("metrics").notNull().default("[]"),
    testimonialRef: text("testimonial_ref").references(() => testimonials.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
  },
  (t) => [
    uniqueIndex("idx_case_studies_slug").on(t.slug),
    index("idx_case_studies_industry").on(t.clientIndustry),
    index("idx_case_studies_testimonial").on(t.testimonialRef),
  ],
);

/* --------------------------------- Ops --------------------------------- */

export const dailyStats = sqliteTable(
  "daily_stats",
  {
    date: text("date").notNull(),
    path: text("path").notNull(),
    event: text("event").notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    primaryKey({ columns: [t.date, t.path, t.event] }),
    index("idx_daily_stats_date").on(t.date),
    index("idx_daily_stats_event").on(t.event),
  ],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id").references(() => user.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    diff: text("diff"),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  },
  (t) => [
    index("idx_audit_actor").on(t.actorId),
    index("idx_audit_entity").on(t.entity, t.entityId),
    index("idx_audit_created").on(t.createdAt),
  ],
);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(now),
  updatedById: text("updated_by_id").references(() => user.id, {
    onDelete: "set null",
  }),
});

export const schema = {
  user,
  session,
  account,
  verification,
  loginAttempts,
  rateLimits,
  twoFactor,
  media,
  portfolioItems,
  portfolioImages,
  blogPosts,
  tags,
  postTags,
  leads,
  leadNotes,
  leadEmails,
  tasks,
  taskAssignees,
  siteSettings,
  services,
  testimonials,
  careers,
  caseStudies,
  dailyStats,
  auditLogs,
  settings,
};

export type Schema = typeof schema;
