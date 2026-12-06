export type BarbershopBrandKind = "logo" | "cover";

const bucketName = "barbershop-logos";

export function getBarbershopBrandPath(shopId: string, kind: BarbershopBrandKind) {
  return `${shopId}/${kind}`;
}

export function isBarbershopBrandReference(
  reference: string | null | undefined,
  shopId: string,
  kind: BarbershopBrandKind,
) {
  const value = reference?.trim();
  if (!value) return false;

  const objectPath = getBarbershopBrandPath(shopId, kind);
  if (value === objectPath) return true;

  try {
    const url = new URL(value);
    const pathname = decodeURIComponent(url.pathname);
    return ["public", "sign", "authenticated"].some(
      (access) => pathname === `/storage/v1/object/${access}/${bucketName}/${objectPath}`,
    );
  } catch {
    return false;
  }
}

export function getBarbershopBrandUrl(
  reference: string | null | undefined,
  shopId: string,
  kind: BarbershopBrandKind,
) {
  if (!isBarbershopBrandReference(reference, shopId, kind)) return null;
  return `/api/public/barbershop-brand/${encodeURIComponent(shopId)}/${kind}`;
}
