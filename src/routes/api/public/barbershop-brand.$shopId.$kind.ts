import { createFileRoute } from "@tanstack/react-router";
import { handleBarbershopBrandRequest } from "@/lib/barbershop-brand-access";

export const Route = createFileRoute("/api/public/barbershop-brand/$shopId/$kind")({
  server: {
    handlers: {
      GET: ({ params }) => handleBarbershopBrandRequest(params.shopId, params.kind),
    },
  },
});
