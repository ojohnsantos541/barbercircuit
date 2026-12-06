import { z } from "zod";
import { catalogPhotoBucket, getCatalogPhotoPath, type CatalogPhotoKind } from "./catalog-photo";

type PhotoClient = {
  findActiveShop: (shopId: string) => Promise<{ data: { id: string } | null; error: unknown }>;
  findPhoto: (shopId: string, kind: CatalogPhotoKind, itemId: string) => Promise<{ data: { photo_url: string | null } | null; error: unknown }>;
  download: (kind: CatalogPhotoKind, path: string) => Promise<{ data: Blob | null; error: unknown }>;
};

async function createClient(): Promise<PhotoClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    findActiveShop: async (shopId) => supabaseAdmin.from("barbershops").select("id").eq("id", shopId).eq("is_active", true).maybeSingle(),
    findPhoto: async (shopId, kind, itemId) => supabaseAdmin.from(kind === "service" ? "services" : "barbers").select("photo_url").eq("id", itemId).eq("barbershop_id", shopId).maybeSingle(),
    download: async (kind, path) => supabaseAdmin.storage.from(catalogPhotoBucket(kind)).download(path),
  };
}

const headers = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
function unavailable(status: 404 | 500) {
  return new Response("Imagem indisponível.", { status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
}

export async function handleCatalogPhotoRequest(shopId: string, kind: string, itemId: string, dependencies: { getClient?: () => Promise<PhotoClient> } = {}) {
  if (!z.string().uuid().safeParse(shopId).success || !z.string().uuid().safeParse(itemId).success || (kind !== "service" && kind !== "barber")) return unavailable(404);
  try {
    const client = await (dependencies.getClient ?? createClient)();
    const shop = await client.findActiveShop(shopId);
    if (shop.error) return unavailable(500);
    if (!shop.data || shop.data.id !== shopId) return unavailable(404);
    const item = await client.findPhoto(shopId, kind, itemId);
    if (item.error) return unavailable(500);
    const path = getCatalogPhotoPath(item.data?.photo_url, shopId, kind, itemId);
    if (!path) return unavailable(404);
    const file = await client.download(kind, path);
    if (file.error || !file.data || !["image/jpeg", "image/png", "image/webp"].includes(file.data.type)) return unavailable(404);
    return new Response(file.data, { headers: { ...headers, "Content-Type": file.data.type, "Content-Length": String(file.data.size) } });
  } catch {
    return unavailable(500);
  }
}