import { describe, expect, test } from "bun:test";
import { appRouter } from "../src/routers";
import { baseUser, makeCtx, makeTestDb } from "./helpers";
import { schema } from "@company/db";

describe("Phase 4 media guards", () => {
  test("signUpload requires portfolio.write and fixed folder", async () => {
    const { db } = makeTestDb();
    const now = new Date();
    await db
      .insert(schema.user)
      .values({ ...baseUser, id: "staff1", role: "staff", createdAt: now, updatedAt: now });
    const staff = appRouter.createCaller(
      makeCtx({ db, session: { user: { ...baseUser, id: "staff1", role: "staff" } } }) as never,
    );
    await expect(
      staff.admin.media.signUpload({ folder: "portfolio" } as any),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await db.insert(schema.user).values({
      ...baseUser,
      id: "adminm",
      email: "adminm@example.com",
      role: "admin",
      createdAt: now,
      updatedAt: now,
    });
    const admin = appRouter.createCaller(
      makeCtx({
        db,
        session: {
          user: { ...baseUser, id: "adminm", email: "adminm@example.com", role: "admin" },
        },
        storage: {
          name: "mock",
          cloudName: "mock",
          async signUpload(folder: any) {
            return {
              cloudName: "mock",
              apiKey: "k",
              timestamp: 123,
              folder,
              resourceType: "image",
              allowedFormats: "jpg,jpeg,png,webp,gif,avif",
              maxBytes: 5000000,
              signature: "sig",
            };
          },
        },
      }) as never,
    );
    await expect(admin.admin.media.signUpload({ folder: "evil" as any })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    const ok = await admin.admin.media.signUpload({ folder: "blog" });
    expect(ok.folder).toBe("blog");
    expect(ok.allowedFormats).toContain("png");
    expect(ok.maxBytes).toBe(5_000_000);
  });
});
