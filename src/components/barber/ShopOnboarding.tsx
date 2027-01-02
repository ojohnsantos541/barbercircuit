import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { myShopQuery, slugify } from "@/lib/my-shop";
import { createMyShop } from "@/lib/barbershop-onboarding.functions";
import { lookupBarbershopCep } from "@/lib/shop-location.functions";

export function ShopOnboarding() {
  const qc = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [cep, setCep] = useState("");
  const [address, setAddress] = useState("");
  const [number, setNumber] = useState("");
  const [cityState, setCityState] = useState("");
  const [cepLoading, setCepLoading] = useState(false);
  const createShop = useServerFn(createMyShop);
  const lookupCep = useServerFn(lookupBarbershopCep);

  async function fillAddress(value: string) {
    const digits = value.replace(/\D/g, "");
    if (digits.length !== 8) return;
    setCepLoading(true);
    try {
      const location = await lookupCep({ data: { cep: digits } });
      setAddress([location.street, location.neighborhood, `${location.city} - ${location.state}`].filter(Boolean).join(", "));
      setCep(location.cep);
      setCityState(`${location.city} - ${location.state}`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível consultar o CEP.");
    } finally {
      setCepLoading(false);
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name")).trim();
    setLoading(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setLoading(false); return; }

    // Keep onboarding resilient if the Auth user exists but its profile trigger
    // did not create the corresponding public.profiles row.
    const { error: profileError } = await supabase.from("profiles").upsert(
      {
        id: u.user.id,
        full_name: typeof u.user.user_metadata?.['full_name'] === "string"
          ? u.user.user_metadata['full_name'].trim() || null
          : null,
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
    if (profileError) {
      setLoading(false);
      toast.error("Não foi possível preparar seu perfil. Saia da conta e entre novamente.");
      return;
    }
    const { data: existing, error: lookupError } = await supabase.from("barbershops").select("id").eq("owner_user_id", u.user.id).maybeSingle();
    if (lookupError) { setLoading(false); toast.error("Sua conta possui mais de uma barbearia cadastrada. Corrija os registros antes de continuar."); return; }
    if (existing) { setLoading(false); toast.success("Sua barbearia já está cadastrada."); qc.invalidateQueries({ queryKey: myShopQuery.queryKey }); return; }
    try {
      await createShop({ data: { name, slug: `${slugify(name) || "barbearia"}-${Math.random().toString(36).slice(2, 6)}`, phone: String(f.get("phone")) || "", address, number, cep } });
    } catch (cause) {
      setLoading(false);
      toast.error(cause instanceof Error ? cause.message : "Não foi possível cadastrar a barbearia.");
      return;
    }
    setLoading(false);
    toast.success("Barbearia cadastrada com sucesso!");
    qc.invalidateQueries({ queryKey: myShopQuery.queryKey });
  }
  return (
    <div className="mx-auto max-w-lg panel p-8">
      <h1 className="text-3xl font-semibold">Cadastre sua barbearia</h1>
      <p className="mt-1 text-sm text-muted-foreground">Cadastre sua barbearia para começar a configurar seus serviços e sua agenda.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div className="space-y-1.5"><Label htmlFor="shop-name">Nome da barbearia</Label><Input id="shop-name" name="name" required /></div>
        <div className="space-y-1.5"><Label htmlFor="shop-phone">Telefone / WhatsApp</Label><Input id="shop-phone" name="phone" /></div>
        <div className="space-y-1.5"><Label htmlFor="shop-cep">CEP</Label><Input id="shop-cep" required inputMode="numeric" autoComplete="postal-code" maxLength={9} value={cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")} onChange={(event) => { const nextCep = event.target.value.replace(/\D/g, "").slice(0, 8); if (nextCep !== cep) { setAddress(""); setCityState(""); } setCep(nextCep); }} onBlur={(event) => void fillAddress(event.target.value)} placeholder="00000-000" />{cityState && <p className="text-xs text-muted-foreground">{cityState}{cepLoading ? " · Consultando..." : " · Fuso horário identificado automaticamente"}</p>}</div>
        <div className="grid grid-cols-[1fr_110px] gap-3"><div className="space-y-1.5"><Label htmlFor="shop-address">Endereço</Label><Input id="shop-address" name="address" value={address} onChange={(event) => setAddress(event.target.value)} /></div><div className="space-y-1.5"><Label htmlFor="shop-number">Número</Label><Input id="shop-number" name="number" value={number} onChange={(event) => setNumber(event.target.value)} placeholder="Nº" maxLength={20} /></div></div>
        <Button type="submit" variant="gold" className="w-full" disabled={loading}>{loading ? "Salvando..." : "Cadastrar barbearia"}</Button>
      </form>
    </div>
  );
}
