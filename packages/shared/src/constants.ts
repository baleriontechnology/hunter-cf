export const LEAD_STATUSES = ["new", "contacted", "qualified", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const POSITIVE_LEAD_STATUSES: readonly LeadStatus[] = ["won"];

export const POST_STATUSES = ["draft", "scheduled", "published"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const TASK_STATUSES = ["todo", "in_progress", "done", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const MAX_PAGE_SIZE = 100;

/** Analytics events. */
export const ANALYTICS_EVENTS = ["page_view", "cta_click", "lead_submit"] as const;
export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

export const ADMIN_PAGES = [
  "overview",
  "leads",
  "analytics",
  "portfolio",
  "blog",
  "team",
  "audit",
  "settings",
] as const;
export type AdminPage = (typeof ADMIN_PAGES)[number];

export const TESTIMONIAL_SOURCES = ["Upwork", "Fiverr", "Direct", "LinkedIn"] as const;
export type TestimonialSource = (typeof TESTIMONIAL_SOURCES)[number];

export const EMPLOYMENT_TYPES = ["Full-Time", "Part-Time", "Contract"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const DEFAULT_NAV_ITEMS = [
  { label: "Home", href: "/", order: 0, isActive: true },
  { label: "Services", href: "/services", order: 1, isActive: true },
  { label: "About", href: "/about", order: 2, isActive: true },
  { label: "Portfolio", href: "/portfolio", order: 3, isActive: true },
  { label: "Blog", href: "/blog", order: 4, isActive: true },
  { label: "Contact", href: "/contact", order: 5, isActive: true },
] as const;
