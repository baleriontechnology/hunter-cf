import { and, desc, eq, lte } from "drizzle-orm";
import { schema } from "@company/db";
import type { Db } from "./audit";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function buildSitemapXml(db: Db, origin: string): Promise<string> {
  const now = new Date();
  const posts = await db
    .select({ slug: schema.blogPosts.slug, updatedAt: schema.blogPosts.updatedAt })
    .from(schema.blogPosts)
    .where(and(eq(schema.blogPosts.status, "published"), lte(schema.blogPosts.publishedAt, now)))
    .orderBy(desc(schema.blogPosts.publishedAt))
    .limit(500);
  const projects = await db
    .select({ slug: schema.portfolioItems.slug, updatedAt: schema.portfolioItems.updatedAt })
    .from(schema.portfolioItems)
    .where(eq(schema.portfolioItems.published, true))
    .orderBy(desc(schema.portfolioItems.updatedAt))
    .limit(500);

  const staticUrls = ["/", "/services", "/about", "/contact", "/portfolio", "/blog"];
  const urls = [
    ...staticUrls.map((p) => `<url><loc>${esc(origin + p)}</loc></url>`),
    ...projects.map(
      (p) =>
        `<url><loc>${esc(`${origin}/portfolio/${p.slug}`)}</loc><lastmod>${p.updatedAt.toISOString().slice(0, 10)}</lastmod></url>`,
    ),
    ...posts.map(
      (p) =>
        `<url><loc>${esc(`${origin}/blog/${p.slug}`)}</loc><lastmod>${p.updatedAt.toISOString().slice(0, 10)}</lastmod></url>`,
    ),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`;
}

export async function buildRssXml(db: Db, origin: string): Promise<string> {
  const now = new Date();
  const posts = await db
    .select({
      slug: schema.blogPosts.slug,
      title: schema.blogPosts.title,
      excerpt: schema.blogPosts.excerpt,
      publishedAt: schema.blogPosts.publishedAt,
    })
    .from(schema.blogPosts)
    .where(and(eq(schema.blogPosts.status, "published"), lte(schema.blogPosts.publishedAt, now)))
    .orderBy(desc(schema.blogPosts.publishedAt))
    .limit(100);
  const items = posts
    .map(
      (p) =>
        `\n    <item>\n      <title>${esc(p.title)}</title>\n      <link>${esc(`${origin}/blog/${p.slug}`)}</link>\n      <guid>${esc(`${origin}/blog/${p.slug}`)}</guid>\n      ${p.publishedAt ? `<pubDate>${p.publishedAt.toUTCString()}</pubDate>` : ""}\n      ${p.excerpt ? `<description>${esc(p.excerpt)}</description>` : ""}\n    </item>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n    <title>${esc("Balerion Technology Blog")}</title>\n    <link>${esc(origin + "/blog")}</link>\n    <description>${esc("Updates from Balerion Technology")}</description>${items}\n  </channel>\n</rss>`;
}
