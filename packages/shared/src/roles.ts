/**
 * Roles and permissions — the single source of truth.
 * Never hardcode role names in routers; import from here.
 */

export const ROLES = ["super_admin", "admin", "editor", "staff"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "team.manage",
  "settings.manage",
  "audit.read",
  "leads.read",
  "leads.write",
  "analytics.read",
  "portfolio.write",
  "blog.write",
  "tasks.own",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * RBAC map from PLAN.md section 6.
 *  - Team, settings, audit: super_admin only
 *  - Leads, analytics: super_admin + admin
 *  - Portfolio, blog: super_admin + admin + editor
 *  - Own tasks: everyone
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: [...PERMISSIONS],
  admin: [
    "leads.read",
    "leads.write",
    "analytics.read",
    "portfolio.write",
    "blog.write",
    "tasks.own",
  ],
  editor: ["portfolio.write", "blog.write", "tasks.own"],
  staff: ["tasks.own"],
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function roleHasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
