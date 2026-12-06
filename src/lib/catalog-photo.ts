export type CatalogPhotoKind = "service" | "barber";

export function catalogPhotoBucket(kind: CatalogPhotoKind) {
  return kind === "service" ? "service-photos" : "barber-photos";
}

// Stored references are metadata, never browser image URLs.
export function getCatalogPhotoPath(reference: string | null | undefined, shopId: string, kind: CatalogPhotoKind, itemId: string) {
  if (!reference) return null;
  const bucket = catalogPhotoBucket(kind);
  let path: string;
  try {
    const url = new URL(reference);
    if (url.protocol === "storage:" && url.hostname === bucket) {
      path = decodeURIComponent(url.pathname.slice(1));
    } else if (url.protocol === "https:") {
      const prefix = ["public", "sign", "authenticated"].map(access => `/storage/v1/object/${access}/${bucket}/`).find(value => url.pathname.startsWith(value));
      if (!prefix) return null;
      path = decodeURIComponent(url.pathname.slice(prefix.length));
    } else return null;
  } catch {
    return null;
  }
  const parts = path.split("/");
  if (parts.length !== 3 || parts[0] !== shopId || parts[1] !== itemId || !parts[2] || !/^[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(parts[2])) return null;
  return path;
}

export function getCatalogPhotoUrl(reference: string | null | undefined, shopId: string, kind: CatalogPhotoKind, itemId: string) {
  if (!getCatalogPhotoPath(reference, shopId, kind, itemId)) return null;
  return `/api/public/catalog-photo/${encodeURIComponent(shopId)}/${kind}/${encodeURIComponent(itemId)}`;
}