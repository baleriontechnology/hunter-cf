import type { Env } from "../env";
import { isProduction } from "../env";

export const ALLOWED_UPLOAD_FOLDERS = ["portfolio", "blog"] as const;
export type UploadFolder = (typeof ALLOWED_UPLOAD_FOLDERS)[number];
export const ALLOWED_IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp", "gif", "avif"] as const;
export const MAX_IMAGE_BYTES = 5_000_000;
export const UPLOAD_MAX_AGE_SECONDS = 60 * 5;

export interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: UploadFolder;
  resourceType: "image";
  allowedFormats: string;
  maxBytes: number;
  signature: string;
}

export interface StorageProvider {
  readonly name: string;
  readonly cloudName: string | null;
  /** Signed params for a direct browser -> Cloudinary upload (images only). */
  signUpload(folder: UploadFolder): Promise<UploadSignature>;
}

async function sha1Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function assertFolder(folder: string): asserts folder is UploadFolder {
  if (!ALLOWED_UPLOAD_FOLDERS.includes(folder as UploadFolder)) {
    throw new Error("Invalid upload folder");
  }
}

/**
 * Cloudinary adapter (PLAN.md Phase 4). The API secret stays server-side;
 * only signed upload parameters are returned to the browser.
 */
export function createStorageProvider(env: Env): StorageProvider {
  const cloudName = env.CLOUDINARY_CLOUD_NAME;
  const apiKey = env.CLOUDINARY_API_KEY;
  const apiSecret = env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    // Mock storage is for local/staging only. It must never be reachable in production.
    if (!isProduction(env)) {
      return {
        name: "mock",
        cloudName: "mock",
        async signUpload(folder) {
          assertFolder(folder);
          const timestamp = Math.floor(Date.now() / 1000);
          const allowedFormats = ALLOWED_IMAGE_FORMATS.join(",");
          return {
            cloudName: "mock",
            apiKey: "mock",
            timestamp,
            folder,
            resourceType: "image",
            allowedFormats,
            maxBytes: MAX_IMAGE_BYTES,
            signature: `mock-${await sha1Hex(`${folder}:${timestamp}:${allowedFormats}`)}`,
          };
        },
      };
    }
    return {
      name: "unconfigured",
      cloudName: null,
      async signUpload() {
        throw new Error(
          "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.",
        );
      },
    };
  }

  return {
    name: "cloudinary",
    cloudName,
    async signUpload(folder) {
      assertFolder(folder);
      const timestamp = Math.floor(Date.now() / 1000);
      const allowedFormats = ALLOWED_IMAGE_FORMATS.join(",");
      // Cloudinary signature: params sorted alphabetically, joined with "&", then api_secret appended.
      const toSign = `allowed_formats=${allowedFormats}&folder=${folder}&timestamp=${timestamp}${apiSecret}`;
      const signature = await sha1Hex(toSign);
      return {
        cloudName,
        apiKey,
        timestamp,
        folder,
        resourceType: "image",
        allowedFormats,
        maxBytes: MAX_IMAGE_BYTES,
        signature,
      };
    },
  };
}
