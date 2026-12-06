import { z } from "zod";
import {
  getBarbershopBrandPath,
  isBarbershopBrandReference,
  type BarbershopBrandKind,
} from "@/lib/barbershop-brand";

const bucketName = "barbershop-logos";
const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

type ActiveShop = {
  id: string;
  logo_url: string | null;
  cover_image_url: string | null;
};

type AccessClient = {
  findActiveShop: (shopId: string) => Promise<{
    data: ActiveShop | null;
    error: { code?: string | null } | null;
  }>;
  download: (path: string) => Promise<{ data: Blob | null; error: unknown }>;
};

type HandlerDependencies = {
  getClient?: () => Promise<AccessClient>;
};

async function createDefaultClient(): Promise<AccessClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    findActiveShop: async (shopId) => supabaseAdmin
      .from("barbershops")
      .select("id,logo_url,cover_image_url")
      .eq("id", shopId)
      .eq("is_active", true)
      .maybeSingle(),
    download: async (path) => supabaseAdmin.storage.from(bucketName).download(path),
  };
}

function unavailableResponse(status: 404 | 500) {
  return new Response(status === 404 ? "Imagem indisponível." : "Não foi possível carregar a imagem.", {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function handleBarbershopBrandRequest(
  shopId: string,
  kind: string,
  dependencies: HandlerDependencies = {},
) {
  if (!z.string().uuid().safeParse(shopId).success || !["logo", "cover"].includes(kind)) {
    return unavailableResponse(404);
  }

  const brandKind = kind as BarbershopBrandKind;
  let client: AccessClient;
  try {
    client = await (dependencies.getClient ?? createDefaultClient)();
  } catch {
    return unavailableResponse(500);
  }

  const { data: shop, error: lookupError } = await client.findActiveShop(shopId);
  if (lookupError) {
    console.error("[Barbershop brand] Active shop lookup failed:", lookupError.code ?? "UNKNOWN");
    return unavailableResponse(500);
  }
  if (!shop) return unavailableResponse(404);

  const reference = brandKind === "logo" ? shop.logo_url : shop.cover_image_url;
  if (!isBarbershopBrandReference(reference, shop.id, brandKind)) return unavailableResponse(404);

  const { data: file, error: downloadError } = await client.download(
    getBarbershopBrandPath(shop.id, brandKind),
  );
  if (downloadError || !file || !allowedMimeTypes.has(file.type)) return unavailableResponse(404);

  return new Response(file, {
    status: 200,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Content-Length": String(file.size),
      "Content-Type": file.type,
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
