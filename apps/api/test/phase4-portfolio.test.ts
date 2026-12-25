import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { appRouter } from "../src/routers";
import { schema } from "@company/db";
import { baseUser, makeCtx, makeTestDb } from "./helpers";

describe("Phase 4 portfolio/media (mock storage)", () => {
  test("admin can sign upload, register media, CRUD portfolio; public sees published only", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db
      .insert(schema.user)
      .values({ ...baseUser, id: "admin1", role: "admin", createdAt: now, updatedAt: now });
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: { user: { ...baseUser, id: "admin1", role: "admin" } },
        storage: {
          name: "mock",
          cloudName: "mock",
          async signUpload(folder: any) {
            return {
              cloudName: "mock",
              apiKey: "k",
              timestamp: 1,
              folder,
              resourceType: "image",
              allowedFormats: "jpg,png",
              maxBytes: 5000000,
              signature: "sig",
            };
          },
        },
      }) as never,
    );

    const signed = await admin.admin.media.signUpload({ folder: "portfolio" });
    expect(signed).toMatchObject({
      cloudName: "mock",
      folder: "portfolio",
      resourceType: "image",
      maxBytes: 5_000_000,
    });

    const media = await admin.admin.media.register({
      publicId: "portfolio/p1.jpg",
      url: "https://res.cloudinary.com/demo/image/upload/v1/portfolio/p1.jpg",
      width: 100,
      height: 100,
      bytes: 1234,
      alt: "p1",
      format: "jpg",
      resourceType: "image",
    });
    expect(media.ok).toBe(true);

    const created = await admin.admin.portfolio.upsert({
      slug: "my-project",
      title: "My Project",
      summary: "Summary",
      techStack: ["ts"],
      featured: true,
      published: false,
      sortOrder: 1,
      coverImageId: media.id,
    });
    expect(created.ok).toBe(true);

    const pubCaller = appRouter.createCaller(makeCtx({ db }) as never);
    const before = await pubCaller.public.portfolio.list({ limit: 20, offset: 0 });
    expect(before.items.length).toBe(0);

    await admin.admin.portfolio.upsert({
      id: created.id,
      slug: "my-project",
      title: "My Project",
      summary: "Summary",
      techStack: ["ts"],
      featured: true,
      published: true,
      sortOrder: 1,
      coverImageId: media.id,
    });
    const after = await pubCaller.public.portfolio.list({ limit: 20, offset: 0 });
    expect(after.items[0]?.slug).toBe("my-project");

    const detail = await pubCaller.public.portfolio.bySlug({ slug: "my-project" });
    expect(detail.item.title).toBe("My Project");

    await admin.admin.portfolio.toggleFeatured({ id: created.id, featured: false });
    const got = await admin.admin.portfolio.get({ id: created.id });
    expect(got.item.featured).toBe(false);

    await admin.admin.portfolio.remove({ id: created.id });
    await expect(pubCaller.public.portfolio.bySlug({ slug: "my-project" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    // delete orphans media (does not delete Cloudinary asset here)
    const [m] = await db.select().from(schema.media).where(eq(schema.media.id, media.id));
    expect(m?.orphaned).toBe(true);
  });

  test("media.register rejects foreign/mismatched URL or publicId", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db
      .insert(schema.user)
      .values({ ...baseUser, id: "admin2", role: "admin", createdAt: now, updatedAt: now });
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: { user: { ...baseUser, id: "admin2", role: "admin" } },
        storage: {
          name: "cloudinary",
          cloudName: "mycloud",
          async signUpload(folder: any) {
            return {
              cloudName: "mycloud",
              apiKey: "k",
              timestamp: 1,
              folder,
              resourceType: "image",
              allowedFormats: "jpg,png",
              maxBytes: 5000000,
              signature: "sig",
            };
          },
        },
      }) as never,
    );

    await expect(
      admin.admin.media.register({
        publicId: "evil/p1.jpg",
        url: "https://res.cloudinary.com/mycloud/image/upload/v1/evil/p1.jpg",
        format: "jpg",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      admin.admin.media.register({
        publicId: "portfolio/p1.jpg",
        url: "https://evil.com/p1.jpg",
        format: "jpg",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      admin.admin.media.register({
        publicId: "portfolio/p1.jpg",
        url: "https://res.cloudinary.com/other/image/upload/v1/portfolio/p1.jpg",
        format: "jpg",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  test("portfolio URLs allow only http/https", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db
      .insert(schema.user)
      .values({ ...baseUser, id: "admin3", role: "admin", createdAt: now, updatedAt: now });
    const admin = appRouter.createCaller(
      makeCtx({ db, session: { user: { ...baseUser, id: "admin3", role: "admin" } } }) as never,
    );
    await expect(
      admin.admin.portfolio.upsert({
        slug: "x",
        title: "X",
        techStack: [],
        featured: false,
        published: false,
        sortOrder: 0,
        liveUrl: "javascript:alert(1)" as any,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
