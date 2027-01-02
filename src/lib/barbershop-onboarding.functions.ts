import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveBrazilianCep } from "./shop-location.server";

const createShopSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da barbearia.").max(100),
  slug: z.string().trim().min(3).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use letras minúsculas, números e hífens."),
  address: z.string().trim().max(200).optional().default(""),
  number: z.string().trim().max(20).optional().default(""),
  cep: z.string().regex(/^\d{8}$/, "Informe um CEP válido."),
  phone: z.string().trim().max(30).optional().default(""),
});

export const createMyShop = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createShopSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: existing, error: lookupError } = await context.supabase
      .from("barbershops")
      .select("*")
      .eq("owner_user_id", context.userId)
      .maybeSingle();

    if (lookupError) throw new Error("Não foi possível verificar seu cadastro. Tente novamente.");
    if (existing) return existing;
    const location = await resolveBrazilianCep(data.cep);
    const resolvedAddress = [location.street, location.neighborhood, `${location.city} - ${location.state}`].filter(Boolean).join(", ");

    const { data: shop, error } = await context.supabase
      .from("barbershops")
      .insert({
        name: data.name,
        slug: data.slug,
        address: data.address || resolvedAddress || null,
        address_number: data.number || null,
        cep: location.cep,
        city: location.city,
        state: location.state,
        timezone: location.timezone,
        phone: data.phone || null,
        owner_user_id: context.userId,
        is_active: true,
      })
      .select("*")
      .single();

    if (!error && shop) return shop;

    // A second request may have created this owner's shop at the same time.
    if (error?.code === "23505") {
      const { data: concurrentShop } = await context.supabase
        .from("barbershops")
        .select("*")
        .eq("owner_user_id", context.userId)
        .maybeSingle();

      if (concurrentShop) return concurrentShop;
      throw new Error("Este link já está sendo usado. Altere o identificador e tente novamente.");
    }

    throw new Error("Não foi possível criar sua barbearia. Tente novamente.");
  });
