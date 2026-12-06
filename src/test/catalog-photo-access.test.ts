import { describe, expect, it, vi } from "vitest";
import { handleCatalogPhotoRequest } from "@/lib/catalog-photo-access";
import { getCatalogPhotoPath, getCatalogPhotoUrl, catalogPhotoBucket } from "@/lib/catalog-photo";
import { barberSchema, serviceSchema } from "@/lib/catalog-schema";

const shopId = "00000000-0000-0000-0000-000000000010";
const itemId = "00000000-0000-0000-0000-000000000020";

describe.each(["service", "barber"] as const)("%s photo protection", (kind) => {
  const bucket = catalogPhotoBucket(kind);
  const path = `${shopId}/${itemId}/photo.jpg`;
  const legacyUrl = `https://example.supabase.co/storage/v1/object/public/${bucket}/${path}`;
  function setup() {
    const findActiveShop = vi.fn(async () => ({ data: { id: shopId } as { id: string } | null, error: null as unknown }));
    const findPhoto = vi.fn(async () => ({ data: { photo_url: legacyUrl } as { photo_url: string | null } | null, error: null as unknown }));
    const download = vi.fn(async () => ({ data: new Blob(["photo"], { type: "image/jpeg" }), error: null as unknown }));
    const client = { findActiveShop, findPhoto, download };
    return { client, getClient: async () => client };
  }

  it("revokes the same address immediately after shop suspension", async () => {
    const dependencies = setup();
    const response = await handleCatalogPhotoRequest(shopId, kind, itemId, dependencies);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(dependencies.client.download).toHaveBeenCalledWith(kind, path);
    dependencies.client.findActiveShop.mockResolvedValue({ data: null, error: null });
    const revoked = await handleCatalogPhotoRequest(shopId, kind, itemId, dependencies);
    expect(revoked.status).toBe(404);
    expect(revoked.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(dependencies.client.download).toHaveBeenCalledTimes(1);
  });

  it("resolves both existing links and private references without exposing storage links", () => {
    for (const reference of [legacyUrl, `storage://${bucket}/${path}`]) {
      expect(getCatalogPhotoPath(reference, shopId, kind, itemId)).toBe(path);
      expect(getCatalogPhotoUrl(reference, shopId, kind, itemId)).toBe(`/api/public/catalog-photo/${shopId}/${kind}/${itemId}`);
    }
  });

  it("accepts private upload references through the existing save validation", () => {
    const reference = `storage://${bucket}/${path}`;
    const parsed = kind === "service"
      ? serviceSchema.parse({ name: "Corte", description: "", duration_minutes: 30, price: 50, active: true, photo_url: reference })
      : barberSchema.parse({ name: "João", specialty: "", phone: "", active: true, photo_url: reference });
    expect(parsed.photo_url).toBe(reference);
  });

  it("rejects cross-tenant objects, other items, traversal and wrong buckets", async () => {
    const dependencies = setup();
    for (const reference of [
      `storage://${bucket}/${itemId}/${itemId}/photo.jpg`,
      `storage://${bucket}/${shopId}/${shopId}/photo.jpg`,
      `storage://${bucket}/${shopId}/${itemId}/%2E%2E%2Fphoto.jpg`,
      `storage://other-bucket/${path}`,
      "https://external.example/photo.jpg",
    ]) {
      dependencies.client.findPhoto.mockResolvedValue({ data: { photo_url: reference }, error: null });
      expect((await handleCatalogPhotoRequest(shopId, kind, itemId, dependencies)).status).toBe(404);
    }
    expect(dependencies.client.download).not.toHaveBeenCalled();
  });

  it("does not download deleted or unregistered item photos", async () => {
    const dependencies = setup();
    dependencies.client.findPhoto.mockResolvedValue({ data: null, error: null });
    expect((await handleCatalogPhotoRequest(shopId, kind, itemId, dependencies)).status).toBe(404);
    expect(dependencies.client.findPhoto).toHaveBeenCalledWith(shopId, kind, itemId);
    expect(dependencies.client.download).not.toHaveBeenCalled();
  });

  it("fails closed on lookup and storage errors", async () => {
    const dependencies = setup();
    dependencies.client.findActiveShop.mockResolvedValueOnce({ data: null, error: new Error("private detail") });
    const response = await handleCatalogPhotoRequest(shopId, kind, itemId, dependencies);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("private detail");
    expect(dependencies.client.download).not.toHaveBeenCalled();
    dependencies.client.download.mockResolvedValueOnce({ data: new Blob(["photo"], { type: "image/jpeg" }), error: new Error("storage") });
    expect((await handleCatalogPhotoRequest(shopId, kind, itemId, dependencies)).status).toBe(404);
  });

  it("rejects unsupported file content", async () => {
    const dependencies = setup();
    dependencies.client.download.mockResolvedValueOnce({ data: new Blob(["script"], { type: "text/html" }), error: null });
    expect((await handleCatalogPhotoRequest(shopId, kind, itemId, dependencies)).status).toBe(404);
  });

  it("rejects malformed inputs before connecting to storage", async () => {
    const dependencies = setup();
    expect((await handleCatalogPhotoRequest("invalid", kind, itemId, dependencies)).status).toBe(404);
    expect((await handleCatalogPhotoRequest(shopId, "invalid", itemId, dependencies)).status).toBe(404);
    expect((await handleCatalogPhotoRequest(shopId, kind, "invalid", dependencies)).status).toBe(404);
    expect(dependencies.client.findActiveShop).not.toHaveBeenCalled();
  });
});