import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveBrazilianCep } from "./shop-location.server";

const shopSchema = z.object({
  name: z.string().trim().min(2).max(100),
  cep: z.string().regex(/^(?:\d{8})?$/, "Informe um CEP válido.").optional().default(""),
  address: z.string().trim().max(200).optional().default(""),
  number: z.string().trim().max(20).optional().default(""),
  phone: z.string().trim().max(30).optional().default(""),
  slug: z.string().trim().min(3).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  slogan: z.string().trim().max(120).optional().default(""),
  logo_url: z.string().trim().max(1200).optional().default(""),
  cover_image_url: z.string().trim().max(1200).optional().default(""),
  public_hours_text: z.string().trim().max(2000).optional().default(""),
});

export const updateMyShop = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => shopSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: shop, error: lookupError } = await context.supabase
      .from("barbershops")
      .select("id")
      .eq("owner_user_id", context.userId)
      .maybeSingle();

    if (lookupError) throw new Error("Não foi possível identificar sua barbearia.");
    if (!shop) throw new Error("Cadastre sua barbearia antes de alterar as configurações.");
    const location = data.cep ? await resolveBrazilianCep(data.cep) : null;
    const resolvedAddress = location ? [location.street, location.neighborhood, `${location.city} - ${location.state}`].filter(Boolean).join(", ") : "";

    const { data: updated, error } = await context.supabase
      .from("barbershops")
      .update({
        name: data.name,
        address: data.address || resolvedAddress || null,
        address_number: data.number || null,
        ...(location ? { cep: location.cep, city: location.city, state: location.state, timezone: location.timezone } : {}),
        phone: data.phone || null,
        slug: data.slug,
        slogan: data.slogan || null,
        logo_url: data.logo_url || null,
        cover_image_url: data.cover_image_url || null,
        public_hours_text: data.public_hours_text || null,
      })
      .eq("id", shop.id)
      .eq("owner_user_id", context.userId)
      .select("*")
      .single();

    if (error) throw new Error(error.code === "23505" ? "Este link de agendamento já está sendo usado. Escolha outro." : "Não foi possível salvar as configurações.");
    return updated;
  });
