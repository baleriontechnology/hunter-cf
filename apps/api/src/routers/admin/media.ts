import { mediaRegisterSchema } from "@company/shared";
import { z } from "zod";
import { schema } from "@company/db";
import { permissionProcedure, router, TRPCError } from "../../trpc";
import { writeAudit } from "../../lib/audit";
import { newId } from "../../lib/id";
import { ALLOWED_IMAGE_FORMATS, ALLOWED_UPLOAD_FOLDERS, MAX_IMAGE_BYTES } from "../../lib/storage";

const signUploadSchema = z.strictObject({
  folder: z.enum(ALLOWED_UPLOAD_FOLDERS).default("portfolio"),
});

function assertOwnedAsset(
  input: { publicId: string; url: string; format?: string; resourceType?: string; bytes?: number },
  cloudName: string | null,
) {
  if (!ALLOWED_UPLOAD_FOLDERS.some((f) => input.publicId.startsWith(`${f}/`))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid asset folder" });
  }
  if (input.resourceType && input.resourceType !== "image") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Only image uploads are allowed" });
  }
  const fmt = (input.format ?? input.publicId.split(".").pop() ?? "").toLowerCase();
  if (!ALLOWED_IMAGE_FORMATS.includes(fmt as (typeof ALLOWED_IMAGE_FORMATS)[number])) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Unsupported image format" });
  }
  if (input.bytes && input.bytes > MAX_IMAGE_BYTES) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Image exceeds size limit" });
  }
  let u: URL;
  try {
    u = new URL(input.url);
  } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid asset URL" });
  }
  if (u.protocol !== "https:")
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid asset URL" });
  const hostOk = u.hostname === "res.cloudinary.com" || u.hostname.endsWith(".cloudinary.com");
  if (!hostOk)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Asset URL must be Cloudinary" });
  // Ensure URL references our cloud when configured (mock allows any cloud name).
  if (cloudName && cloudName !== "mock") {
    const parts = u.pathname.split("/").filter(Boolean); // [<cloud>, image/upload, ...]
    if (parts[0] !== cloudName)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Asset cloud mismatch" });
  }
}

export const adminMediaRouter = router({
  signUpload: permissionProcedure("portfolio.write")
    .input(signUploadSchema)
    .mutation(async ({ ctx, input }) => {
      const signed = await ctx.storage.signUpload(input.folder);
      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "media.sign_upload",
        entity: "media",
        entityId: null,
        diff: { folder: input.folder, provider: ctx.storage.name },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });
      return signed;
    }),

  register: permissionProcedure("portfolio.write")
    .input(mediaRegisterSchema)
    .mutation(async ({ ctx, input }) => {
      assertOwnedAsset(input, ctx.storage.cloudName);
      const id = newId();
      const now = new Date();
      await ctx.db.insert(schema.media).values({
        id,
        provider: "cloudinary",
        publicId: input.publicId,
        url: input.url,
        format: input.format ?? null,
        resourceType: input.resourceType ?? "image",
        width: input.width ?? null,
        height: input.height ?? null,
        bytes: input.bytes ?? null,
        folder: input.publicId.split("/").slice(0, -1).join("/") || null,
        alt: input.alt ?? null,
        orphaned: false,
        createdAt: now,
      });

      await writeAudit(ctx.db, {
        actorId: ctx.user.id,
        action: "media.register",
        entity: "media",
        entityId: id,
        diff: { publicId: input.publicId, url: input.url },
        ipHash: await ctx.getIpHash(),
        userAgent: ctx.userAgent,
      });

      return { ok: true as const, id };
    }),
});

export type AdminMediaRouter = typeof adminMediaRouter;
