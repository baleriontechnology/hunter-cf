import { describe, expect, test } from "bun:test";
import { createStorageProvider } from "../src/lib/storage";

describe("storage adapter", () => {
  test("uses a mock driver locally/staging without Cloudinary secrets", async () => {
    const provider = createStorageProvider({ ENVIRONMENT: "staging" } as never);
    expect(provider.name).toBe("mock");
    expect(createStorageProvider({ ENVIRONMENT: "development" } as never).name).toBe("mock");
    const signature = await provider.signUpload("portfolio");
    expect(signature).toMatchObject({
      cloudName: "mock",
      apiKey: "mock",
      folder: "portfolio",
      resourceType: "image",
      allowedFormats: "jpg,jpeg,png,webp,gif,avif",
      maxBytes: 5_000_000,
    });
    expect(signature.signature).toMatch(/^mock-[a-f0-9]{40}$/);
  });

  test("production is unconfigured and mock is never reachable", async () => {
    const provider = createStorageProvider({ ENVIRONMENT: "production" } as never);
    expect(provider.name).toBe("unconfigured");
    await expect(provider.signUpload("portfolio")).rejects.toThrow("Cloudinary is not configured");
  });
});
