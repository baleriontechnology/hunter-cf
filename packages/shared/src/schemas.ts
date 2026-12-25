import { z } from "zod";
import {
  ADMIN_PAGES,
  LEAD_STATUSES,
  MAX_PAGE_SIZE,
  POST_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "./constants";

/**
 * Shared Zod schemas. Used by both the API (validation) and the web app (forms).
 * Every input uses strictObject so unknown fields are rejected.
 */

const id = z.string().min(1).max(64);
const shortText = (max = 200) => z.string().trim().min(1).max(max);
const optionalText = (max = 200) => z.string().trim().max(max).optional();

export const paginationSchema = z.strictObject({
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
  offset: z.number().int().min(0).max(1_000_000).default(0),
});

/* -------------------------------- Leads -------------------------------- */

export const leadSubmitSchema = z.strictObject({
  name: shortText(120),
  email: z.email().max(254),
  phone: optionalText(40),
  company: optionalText(160),
  service: optionalText(120),
  budgetMin: z.number().int().min(0).max(100_000_000).optional(),
  budgetMax: z.number().int().min(0).max(100_000_000).optional(),
  message: z.string().trim().min(1).max(5000),
  /** Hidden honeypot field; bots that fill it are silently ignored. */
  honeypot: z.string().max(200).optional(),
  /** Cloudflare Turnstile token. */
  turnstileToken: z.string().min(1).max(4096),
});
export type LeadSubmitInput = z.infer<typeof leadSubmitSchema>;

export const leadListSchema = z.strictObject({
  status: z.enum(LEAD_STATUSES).optional(),
  minBudget: z.number().int().min(0).max(100_000_000).optional(),
  maxBudget: z.number().int().min(0).max(100_000_000).optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
  offset: z.number().int().min(0).max(1_000_000).default(0),
});

export const leadFollowUpsSchema = z.strictObject({
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
  offset: z.number().int().min(0).max(1_000_000).default(0),
});

export const leadExportSchema = z.strictObject({
  status: z.enum(LEAD_STATUSES).optional(),
  minBudget: z.number().int().min(0).max(100_000_000).optional(),
  maxBudget: z.number().int().min(0).max(100_000_000).optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(1000).default(1000),
});

export const leadGetSchema = z.strictObject({ id });

export const leadUpdateStatusSchema = z.strictObject({
  id,
  status: z.enum(LEAD_STATUSES),
});

export const leadAddNoteSchema = z.strictObject({
  id,
  body: z.string().trim().min(1).max(5000),
  followUpAt: z.number().int().nonnegative().optional(),
});

export const leadAssignSchema = z.strictObject({
  id,
  assigneeId: z.string().max(64).nullable(),
});

export const leadReplySchema = z.strictObject({
  id,
  subject: shortText(200),
  body: z.string().trim().min(1).max(20_000),
});

/* ------------------------------- Portfolio ----------------------------- */

export const portfolioListSchema = z.strictObject({
  featured: z.boolean().optional(),
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
  offset: z.number().int().min(0).max(1_000_000).default(0),
});

const httpUrl = z
  .url()
  .max(2048)
  .refine((v) => /^https?:\/\//i.test(v), "URL must use http or https");

export const portfolioUpsertSchema = z.strictObject({
  id: id.optional(),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case"),
  title: shortText(200),
  summary: optionalText(500),
  problem: optionalText(5000),
  solution: optionalText(5000),
  result: optionalText(5000),
  techStack: z.array(z.string().trim().min(1).max(40)).max(40).default([]),
  liveUrl: httpUrl.optional(),
  repoUrl: httpUrl.optional(),
  coverImageId: z.string().max(64).optional(),
  featured: z.boolean().default(false),
  published: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(100000).default(0),
});

export const portfolioBySlugSchema = z.strictObject({ slug: shortText(120) });

/* --------------------------------- Blog -------------------------------- */

export const blogListSchema = z.strictObject({
  tag: z.string().trim().max(60).optional(),
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
  offset: z.number().int().min(0).max(1_000_000).default(0),
});

export const blogUpsertSchema = z.strictObject({
  id: id.optional(),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case"),
  title: shortText(200),
  excerpt: optionalText(400),
  content: z.string().min(1).max(200_000),
  coverImageId: z.string().max(64).optional(),
  status: z.enum(POST_STATUSES).default("draft"),
  scheduledAt: z.number().int().nonnegative().optional(),
  seoTitle: optionalText(200),
  seoDescription: optionalText(320),
  canonicalUrl: httpUrl.optional(),
  ogImageUrl: httpUrl.optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
});

export const blogBySlugSchema = z.strictObject({ slug: shortText(160) });

/* -------------------------------- Tasks -------------------------------- */

export const taskUpsertSchema = z.strictObject({
  id: id.optional(),
  title: shortText(200),
  description: optionalText(5000),
  status: z.enum(TASK_STATUSES).default("todo"),
  priority: z.enum(TASK_PRIORITIES).default("medium"),
  dueAt: z.number().int().nonnegative().optional(),
  leadId: z.string().max(64).optional(),
  assigneeIds: z.array(z.string().max(64)).max(20).default([]),
});

export const taskStatusUpdateSchema = z.strictObject({
  id,
  status: z.enum(TASK_STATUSES),
});

/* ------------------------------ Analytics ------------------------------ */

const ANALYTICS_STATIC_PATHS = [
  "/",
  "/services",
  "/about",
  "/contact",
  "/portfolio",
  "/blog",
] as const;
const ANALYTICS_SLUG_PATH = /^\/(?:blog|portfolio)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const analyticsTrackSchema = z.strictObject({
  path: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .refine(
      (value) =>
        (ANALYTICS_STATIC_PATHS as readonly string[]).includes(value) ||
        ANALYTICS_SLUG_PATH.test(value),
      "path is not an allowed public route",
    ),
  event: z.enum(["page_view", "cta_click"]).default("page_view"),
});

const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");

export const analyticsRangeSchema = z
  .strictObject({
    from: dateOnlySchema,
    to: dateOnlySchema,
  })
  .superRefine((value, ctx) => {
    const from = Date.parse(`${value.from}T00:00:00.000Z`);
    const to = Date.parse(`${value.to}T23:59:59.999Z`);
    if (Number.isNaN(from) || Number.isNaN(to)) {
      ctx.addIssue({ code: "custom", message: "invalid date range" });
      return;
    }
    if (to < from) {
      ctx.addIssue({ code: "custom", message: "to must be on or after from" });
      return;
    }
    if (to - from > 90 * 24 * 60 * 60 * 1000) {
      ctx.addIssue({ code: "custom", message: "date range may not exceed 90 days" });
    }
  });

/* -------------------------------- Media -------------------------------- */

export const mediaRegisterSchema = z.strictObject({
  publicId: shortText(300),
  url: z.url().max(2048),
  format: optionalText(20),
  resourceType: optionalText(40),
  width: z.number().int().min(1).max(100_000).optional(),
  height: z.number().int().min(1).max(100_000).optional(),
  bytes: z.number().int().min(1).max(50_000_000).optional(),
  alt: optionalText(300),
});

/* -------------------------------- Team --------------------------------- */

export const inviteUserSchema = z.strictObject({
  name: shortText(120),
  email: z.email().max(254),
  role: z.enum(["super_admin", "admin", "editor", "staff"]),
});

export const updateUserRoleSchema = z.strictObject({
  userId: id,
  role: z.enum(["super_admin", "admin", "editor", "staff"]),
});

export const setUserEnabledSchema = z.strictObject({
  userId: id,
  enabled: z.boolean(),
});

export const deleteUserSchema = z.strictObject({
  userId: id,
});

export const acceptInviteSchema = z.strictObject({
  token: z.string().min(16).max(512),
  password: z.string().min(12).max(128),
});

export const revokeSessionSchema = z.strictObject({
  sessionId: id,
});
/* ------------------------------- Settings ------------------------------ */

export const navItemSchema = z.strictObject({
  label: shortText(60),
  href: z.string().trim().min(1).max(200),
  order: z.number().int().min(0).max(100).default(0),
  isActive: z.boolean().default(true),
});

export const siteSettingsSchema = z.strictObject({
  siteName: z.string().trim().max(120).default("Balerion Technology"),
  contactEmail: z.email().max(254).optional().or(z.literal("")),
  supportPhone: z.string().trim().max(40).optional().default(""),
  faviconUrl: httpUrl.optional().or(z.literal("")),
  navbarLogoUrl: httpUrl.optional().or(z.literal("")),
  socialLinks: z.strictObject({
    linkedin: httpUrl.optional().or(z.literal("")),
    github: httpUrl.optional().or(z.literal("")),
    twitter: httpUrl.optional().or(z.literal("")),
    upwork: httpUrl.optional().or(z.literal("")),
    fiverr: httpUrl.optional().or(z.literal("")),
  }).default({}),
  seoDefaults: z.strictObject({
    title: z.string().trim().max(200).default(""),
    description: z.string().trim().max(320).default(""),
    ogImage: httpUrl.optional().or(z.literal("")),
  }).default({ title: "", description: "" }),
  navItems: z.array(navItemSchema).max(20).default([]),
});
export type SiteSettings = z.infer<typeof siteSettingsSchema>;

/* ------------------------------- Services ------------------------------ */

export const serviceListSchema = z.strictObject({
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
  offset: z.number().int().min(0).max(1_000_000).default(0),
  search: z.string().trim().max(120).optional(),
  active: z.boolean().optional(),
});

export const serviceUpsertSchema = z.strictObject({
  id: id.optional(),
  title: shortText(160),
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case"),
  shortDescription: z.string().trim().min(1).max(500),
  detailedContent: z.string().trim().max(20_000).default(""),
  icon: z.string().trim().max(500).optional(),
  deliverables: z.array(z.string().trim().min(1).max(200)).max(40).default([]),
  startingPrice: z.number().int().min(0).max(100_000_000).default(0),
  isActive: z.boolean().default(true),
});

export const serviceBySlugSchema = z.strictObject({ slug: shortText(160) });

/* ----------------------------- Testimonials ---------------------------- */

export const testimonialListSchema = z.strictObject({
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
  offset: z.number().int().min(0).max(1_000_000).default(0),
  source: z.enum(["Upwork", "Fiverr", "Direct", "LinkedIn"]).optional(),
  featured: z.boolean().optional(),
});

export const testimonialUpsertSchema = z.strictObject({
  id: id.optional(),
  clientName: shortText(120),
  clientTitle: z.string().trim().max(160).default(""),
  companyName: z.string().trim().max(160).default(""),
  avatarUrl: z.string().trim().max(2048).optional(),
  content: z.string().trim().min(1).max(5000),
  rating: z.number().int().min(1).max(5).default(5),
  source: z.enum(["Upwork", "Fiverr", "Direct", "LinkedIn"]).default("Direct"),
  isFeatured: z.boolean().default(false),
});

/* -------------------------------- Careers ------------------------------ */

export const careerListSchema = z.strictObject({
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
  offset: z.number().int().min(0).max(1_000_000).default(0),
  department: z.string().trim().max(120).optional(),
  employmentType: z.enum(["Full-Time", "Part-Time", "Contract"]).optional(),
  isOpen: z.boolean().optional(),
});

export const careerUpsertSchema = z.strictObject({
  id: id.optional(),
  roleTitle: shortText(160),
  department: z.string().trim().min(1).max(120),
  location: z.string().trim().min(1).max(160),
  employmentType: z.enum(["Full-Time", "Part-Time", "Contract"]).default("Full-Time"),
  description: z.string().trim().min(1).max(20_000),
  requirements: z.array(z.string().trim().min(1).max(400)).max(50).default([]),
  isOpen: z.boolean().default(true),
});

/* ----------------------------- Case Studies ---------------------------- */

export const caseStudyMetricSchema = z.strictObject({
  label: shortText(120),
  value: shortText(80),
});
export type CaseStudyMetric = z.infer<typeof caseStudyMetricSchema>;

export const caseStudyListSchema = z.strictObject({
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
  offset: z.number().int().min(0).max(1_000_000).default(0),
  search: z.string().trim().max(120).optional(),
  clientIndustry: z.string().trim().max(120).optional(),
});

export const caseStudyUpsertSchema = z.strictObject({
  id: id.optional(),
  title: shortText(160),
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case"),
  clientIndustry: shortText(120),
  challenge: z.string().trim().min(1).max(20_000),
  solution: z.string().trim().min(1).max(20_000),
  architectureDetails: z.string().trim().max(20_000).default(""),
  metrics: z.array(caseStudyMetricSchema).max(40).default([]),
  testimonialRef: id.nullable().optional().default(null),
});

export const caseStudyBySlugSchema = z.strictObject({ slug: shortText(160) });

export interface CaseStudyItem {
  id: string;
  title: string;
  slug: string;
  clientIndustry: string;
  challenge: string;
  solution: string;
  architectureDetails: string;
  metrics: CaseStudyMetric[];
  testimonialRef: string | null;
  createdAt: string;
}
