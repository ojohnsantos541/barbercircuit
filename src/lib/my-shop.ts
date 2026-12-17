import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const myShopQuery = queryOptions({
  queryKey: ["my-shop"],
  staleTime: 60_000,
  queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return null;
    const { data, error } = await supabase.from("barbershops").select("*").eq("owner_user_id", u.user.id).maybeSingle();
    if (error) throw error;
    return data;
  },
});

export function slugify(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
}
