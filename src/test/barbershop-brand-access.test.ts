import { describe, expect, it, vi } from "vitest";
import { handleBarbershopBrandRequest } from "@/lib/barbershop-brand-access";
import { getBarbershopBrandUrl } from "@/lib/barbershop-brand";

const shopId = "00000000-0000-0000-0000-000000000010";
const objectPath = `${shopId}/logo`;
const legacyPublicUrl = `https://example.supabase.co/storage/v1/object/public/barbershop-logos/${objectPath}?v=123`;

function clientWith(shop: { logo_url: string | null; cover_image_url: string | null } | null) {
  const download = vi.fn(async () => ({
    data: new Blob(["image"], { type: "image/png" }),
    error: null,
  }));
  return {
    download,
    getClient: async () => ({
      findActiveShop: async () => ({
        data: shop ? { id: shopId, ...shop } : null,
        error: null,
      }),
      download,
    }),
  };
}

describe("barbershop brand access", () => {
  it("revokes the same image address on the next request after suspension", async () => {
    let active = true;
    const download = vi.fn(async () => ({
      data: new Blob(["image"], { type: "image/png" }),
      error: null,
    }));
    const dependencies = {
      getClient: async () => ({
        findActiveShop: async () => ({
          data: active ? { id: shopId, logo_url: legacyPublicUrl, cover_image_url: null } : null,
          error: null,
        }),
        download,
      }),
    };
    expect((await handleBarbershopBrandRequest(shopId, "logo", dependencies)).status).toBe(200);
    active = false;
    expect((await handleBarbershopBrandRequest(shopId, "logo", dependencies)).status).toBe(404);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("serves covers with the same active-shop check and no caching", async () => {
    const client = clientWith({ logo_url: null, cover_image_url: `${shopId}/cover` });
    const response = await handleBarbershopBrandRequest(shopId, "cover", client);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(client.download).toHaveBeenCalledWith(`${shopId}/cover`);
  });

  it("does not serve a logo when the shop is suspended or absent", async () => {
    const client = clientWith(null);
    const response = await handleBarbershopBrandRequest(shopId, "logo", client);

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(client.download).not.toHaveBeenCalled();
  });

  it("serves an active shop logo through the controlled application URL", async () => {
    const client = clientWith({ logo_url: legacyPublicUrl, cover_image_url: null });
    const response = await handleBarbershopBrandRequest(shopId, "logo", client);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(client.download).toHaveBeenCalledWith(objectPath);
    expect(getBarbershopBrandUrl(legacyPublicUrl, shopId, "logo")).toBe(
      `/api/public/barbershop-brand/${shopId}/logo`,
    );
  });

  it("accepts the stored object path used by new uploads", async () => {
    const client = clientWith({ logo_url: objectPath, cover_image_url: null });
    const response = await handleBarbershopBrandRequest(shopId, "logo", client);

    expect(response.status).toBe(200);
    expect(client.download).toHaveBeenCalledWith(objectPath);
  });

  it("does not serve an object unrelated to the shop's registered brand", async () => {
    const client = clientWith({ logo_url: `${shopId}/another-file`, cover_image_url: null });
    const response = await handleBarbershopBrandRequest(shopId, "logo", client);

    expect(response.status).toBe(404);
    expect(client.download).not.toHaveBeenCalled();
  });

  it("rejects unsupported content even for an active shop", async () => {
    const client = clientWith({ logo_url: objectPath, cover_image_url: null });
    client.download.mockResolvedValueOnce({
      data: new Blob(["<script>alert(1)</script>"], { type: "text/html" }),
      error: null,
    });
    const response = await handleBarbershopBrandRequest(shopId, "logo", client);

    expect(response.status).toBe(404);
  });
});
