import { eq } from "drizzle-orm";
import { siteSettingsSchema, DEFAULT_NAV_ITEMS } from "@company/shared";
import { schema } from "@company/db";
import { permissionProcedure, publicProcedure, router } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";

const SETTINGS_ID = "default";

function parseJson<T>(raw: string, fallback: T): T {
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

function normalize(row: typeof schema.siteSettings.$inferSelect | null) {
  const navItems = parseJson<unknown>(row?.navItems ?? "[]", []);
  const base = siteSettingsSchema.parse({
    siteName: row?.siteName ?? "Balerion Technology",
    contactEmail: row?.contactEmail ?? "",
    supportPhone: row?.supportPhone ?? "",
    faviconUrl: row?.faviconUrl ?? "",
    navbarLogoUrl: row?.navbarLogoUrl ?? "",
    socialLinks: parseJson(row?.socialLinks ?? "{}", {}),
    seoDefaults: parseJson(row?.seoDefaults ?? "{}", { title: "", description: "" }),
    navItems: Array.isArray(navItems) && navItems.length > 0 ? navItems : [...DEFAULT_NAV_ITEMS],
  });
  return { ...base, id: row?.id ?? SETTINGS_ID, updatedAt: row?.updatedAt ?? null };
}

export const adminSettingsRouter = router({
  get: permissionProcedure("settings.manage").query(async ({ ctx }) => {
    const [row] = await ctx.db.select().from(schema.siteSettings).where(eq(schema.siteSettings.id, SETTINGS_ID)).limit(1);
    return { settings: normalize(row ?? null) };
  }),

  update: permissionProcedure("settings.manage").input(siteSettingsSchema).mutation(async ({ ctx, input }) => {
    const now = new Date();
    const [existing] = await ctx.db.select({ id: schema.siteSettings.id }).from(schema.siteSettings).where(eq(schema.siteSettings.id, SETTINGS_ID)).limit(1);
    const values = {
      siteName: input.siteName,
      contactEmail: input.contactEmail || "",
      supportPhone: input.supportPhone || "",
      faviconUrl: input.faviconUrl || "",
      navbarLogoUrl: input.navbarLogoUrl || "",
      socialLinks: JSON.stringify(input.socialLinks ?? {}),
      seoDefaults: JSON.stringify(input.seoDefaults ?? {}),
      navItems: JSON.stringify(input.navItems ?? []),
      updatedAt: now,
      updatedById: ctx.user.id,
    };
    if (existing) {
      await ctx.db.update(schema.siteSettings).set(values).where(eq(schema.siteSettings.id, SETTINGS_ID));
    } else {
      await ctx.db.insert(schema.siteSettings).values({ id: SETTINGS_ID, ...values });
    }
    await writeAudit(ctx.db, {
      actorId: ctx.user.id,
      action: "settings.update",
      entity: "site_settings",
      entityId: SETTINGS_ID,
      diff: { siteName: input.siteName },
      ipHash: await ctx.getIpHash(),
      userAgent: ctx.userAgent,
    });
    return { ok: true as const };
  }),
});

export const publicSettingsRouter = router({
  get: publicProcedure.query(async ({ ctx }) => {
    const [row] = await ctx.db.select().from(schema.siteSettings).where(eq(schema.siteSettings.id, SETTINGS_ID)).limit(1);
    return { settings: normalize(row ?? null) };
  }),
});
