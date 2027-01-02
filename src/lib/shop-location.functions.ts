import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveBrazilianCep } from "./shop-location.server";

export const lookupBarbershopCep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ cep: z.string().min(8).max(9) }).parse(input))
  .handler(async ({ data }) => resolveBrazilianCep(data.cep));
