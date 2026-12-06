import { createFileRoute } from "@tanstack/react-router";
import { handleCatalogPhotoRequest } from "@/lib/catalog-photo-access";

export const Route = createFileRoute("/api/public/catalog-photo/$shopId/$kind/$itemId")({
  server: {
    handlers: {
      GET: ({ params }) => handleCatalogPhotoRequest(params.shopId, params.kind, params.itemId),
    },
  },
});