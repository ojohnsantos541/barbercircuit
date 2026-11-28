import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader, Panel } from "@/components/barber/ui";
import { myShopQuery, slugify } from "@/lib/my-shop";
import { updateMyShop } from "@/lib/shop-settings.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/painel/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações — BarberCircuit" }, { name: "description", content: "Dados oficiais, identidade visual e funcionamento da barbearia." }] }),
  component: Config,
});

const weekdays = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"] as const;
type DayHours = { day_of_week: number; is_closed: boolean; open_time: string; close_time: string; break_start: string; break_end: string };
const emptyHours = (): DayHours[] => weekdays.map((_, day_of_week) => ({
  day_of_week, is_closed: true, open_time: "09:00", close_time: "18:00", break_start: "", break_end: "",
}));

function Config() {
  const { data: shop, isPending, error } = useQuery(myShopQuery);
  const [form, setForm] = useState({ name: "", address: "", phone: "", slug: "", slogan: "", logo_url: "" });
  const [slugEdited, setSlugEdited] = useState(false);
  const [hours, setHours] = useState<DayHours[]>(emptyHours());
  const [hoursConfigured, setHoursConfigured] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoInputKey, setLogoInputKey] = useState(0);
  const qc = useQueryClient();
  const save = useServerFn(updateMyShop);

  const hoursQuery = useQuery({
    queryKey: ["barbershop-weekly-hours", shop?.id],
    enabled: Boolean(shop?.id),
    queryFn: async () => {
      const { data, error } = await supabase.from("barbershop_weekly_hours").select("*").eq("barbershop_id", shop!.id).order("day_of_week");
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (shop) setForm({ name: shop.name, address: shop.address ?? "", phone: shop.phone ?? "", slug: shop.slug, slogan: shop.slogan ?? "", logo_url: shop.logo_url ?? "" });
  }, [shop]);

  useEffect(() => {
    if (!hoursQuery.data) return;
    setHoursConfigured(hoursQuery.data.length > 0);
    const next = emptyHours();
    for (const saved of hoursQuery.data) {
      next[saved.day_of_week] = {
        day_of_week: saved.day_of_week,
        is_closed: saved.is_closed,
        open_time: saved.open_time?.slice(0, 5) ?? "09:00",
        close_time: saved.close_time?.slice(0, 5) ?? "18:00",
        break_start: saved.break_start?.slice(0, 5) ?? "",
        break_end: saved.break_end?.slice(0, 5) ?? "",
      };
    }
    setHours(next);
  }, [hoursQuery.data]);

  const publicUrl = useMemo(() => typeof window !== "undefined" ? `${window.location.origin}/b/${form.slug}` : `/b/${form.slug}`, [form.slug]);
  const saveMutation = useMutation({
    mutationFn: save,
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["my-shop"] }); toast.success("Dados da barbearia atualizados."); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar."),
  });

  async function saveHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shop) return;
    try {
    for (const day of hours) {
      if (!day.is_closed && ((!day.open_time || !day.close_time) || day.open_time >= day.close_time)) {
        toast.error(`Confira os horários de ${weekdays[day.day_of_week]}.`);
        return;
      }
      if (!day.is_closed && Boolean(day.break_start) !== Boolean(day.break_end)) {
        toast.error(`Preencha o início e o fim do intervalo de ${weekdays[day.day_of_week]}.`);
        return;
      }
      if (!day.is_closed && day.break_start && (day.break_start <= day.open_time || day.break_end <= day.break_start || day.break_end >= day.close_time)) {
        toast.error(`O intervalo de ${weekdays[day.day_of_week]} precisa ficar dentro do expediente.`);
        return;
      }
    }
    const payload = hours.map((day) => ({
      barbershop_id: shop.id,
      day_of_week: day.day_of_week,
      is_closed: day.is_closed,
      open_time: day.is_closed ? null : day.open_time,
      close_time: day.is_closed ? null : day.close_time,
      break_start: day.is_closed || !day.break_start ? null : day.break_start,
      break_end: day.is_closed || !day.break_end ? null : day.break_end,
    }));
    const { error: saveError } = await supabase.from("barbershop_weekly_hours").upsert(payload, { onConflict: "barbershop_id,day_of_week" });
    if (saveError) throw saveError;
    setHoursConfigured(true);
    await qc.invalidateQueries({ queryKey: ["barbershop-weekly-hours", shop.id] });
    toast.success("Horários gerais salvos. A agenda pública respeitará esse funcionamento.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível salvar os horários.");
    }
  }

  async function uploadLogo(file?: File) {
    if (!file || !shop) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Use uma imagem PNG, JPG ou WebP.");
      setLogoInputKey((key) => key + 1);
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("O logotipo deve ter no máximo 2 MB.");
      setLogoInputKey((key) => key + 1);
      return;
    }
    setLogoBusy(true);
    try {
      const path = `${shop.id}/logo`;
      const { error: uploadError } = await supabase.storage.from("barbershop-logos").upload(path, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from("barbershop-logos").getPublicUrl(path);
      const logoUrl = `${data.publicUrl}?v=${Date.now()}`;
      await save({ data: { ...form, logo_url: logoUrl } });
      setForm((current) => ({ ...current, logo_url: logoUrl }));
      await qc.invalidateQueries({ queryKey: ["my-shop"] });
      toast.success("Logotipo atualizado.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível enviar o logotipo.");
    } finally {
      setLogoBusy(false);
      setLogoInputKey((key) => key + 1);
    }
  }

  async function removeLogo() {
    if (!shop) return;
    setLogoBusy(true);
    try {
      const { error: removeError } = await supabase.storage.from("barbershop-logos").remove([`${shop.id}/logo`]);
      if (removeError) throw removeError;
      await save({ data: { ...form, logo_url: "" } });
      setForm((current) => ({ ...current, logo_url: "" }));
      await qc.invalidateQueries({ queryKey: ["my-shop"] });
      toast.success("Logotipo removido.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível remover o logotipo.");
    } finally {
      setLogoBusy(false);
    }
  }

  if (isPending) return <div className="panel p-8 text-center text-muted-foreground">Carregando configurações...</div>;
  if (error) return <div role="alert" className="panel p-6 text-destructive">{error instanceof Error ? error.message : "Não foi possível carregar sua barbearia."}</div>;
  if (!shop) return <div className="panel p-8 text-center text-muted-foreground">Finalize o cadastro da sua barbearia para configurar seus dados.</div>;

  return <>
    <PageHeader demo={false} title="Configurações" subtitle="Identidade, contato e horários gerais da sua barbearia" />
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Identidade e contato">
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); saveMutation.mutate({ data: form }); }}>
          <div className="space-y-1.5"><Label htmlFor="shop-name">Nome da barbearia</Label><Input id="shop-name" required minLength={2} maxLength={100} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value, slug: slugEdited ? current.slug : slugify(event.target.value) }))} /></div>
          <div className="space-y-1.5"><Label htmlFor="shop-slogan">Slogan</Label><Input id="shop-slogan" maxLength={120} placeholder="Ex.: Seu estilo, nossa tradição" value={form.slogan} onChange={(event) => setForm((current) => ({ ...current, slogan: event.target.value }))} /></div>
          <div className="space-y-1.5"><Label htmlFor="shop-address">Endereço</Label><Input id="shop-address" maxLength={200} value={form.address} onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} /></div>
          <div className="space-y-1.5"><Label htmlFor="shop-phone">Telefone / WhatsApp</Label><Input id="shop-phone" maxLength={30} value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} /></div>
          <div className="space-y-1.5"><Label htmlFor="shop-slug">Identificador do agendamento</Label><Input id="shop-slug" required minLength={3} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} onChange={(event) => { setSlugEdited(true); setForm((current) => ({ ...current, slug: slugify(event.target.value) })); }} /><p className="text-xs text-muted-foreground">Use letras minúsculas, números e hífens. Deve ser exclusivo.</p></div>
          <div className="rounded-lg bg-secondary p-3"><div className="text-xs uppercase text-muted-foreground">Link público</div><div className="mt-1 break-all text-sm">{publicUrl}</div></div>
          <Button type="submit" disabled={saveMutation.isPending}>{saveMutation.isPending ? "Salvando..." : "Salvar alterações"}</Button>
        </form>
      </Panel>
      <Panel title="Logotipo da barbearia">
        <div className="space-y-4">
          {form.logo_url ? <img src={form.logo_url} alt="Logotipo da barbearia" className="h-28 w-28 rounded-xl border bg-white object-contain p-2" /> : <div className="grid h-28 w-28 place-items-center rounded-xl border border-dashed text-muted-foreground"><ImagePlus className="h-8 w-8" /></div>}
          <p className="text-sm text-muted-foreground">PNG, JPG ou WebP. Tamanho máximo de 2 MB. O logotipo será exibido no link público.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={logoBusy} onClick={() => document.getElementById("shop-logo-file")?.click()}>{logoBusy ? "Enviando..." : "Escolher imagem"}</Button>
            {form.logo_url && <Button type="button" variant="ghost" disabled={logoBusy} onClick={removeLogo}><Trash2 className="mr-2 h-4 w-4" />Remover</Button>}
          </div>
          <input key={logoInputKey} id="shop-logo-file" type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => uploadLogo(event.target.files?.[0])} />
        </div>
      </Panel>
    </div>
    <div className="mt-4">
      <Panel title="Horário geral de funcionamento">
        <p className="mb-4 text-sm text-muted-foreground">Define o período em que a barbearia funciona. A agenda de cada profissional continua independente e os horários públicos precisam respeitar os dois expedientes.</p>
        {hoursQuery.isPending ? <p className="text-sm text-muted-foreground">Carregando horários...</p> : hoursQuery.error ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar os horários gerais.</p> : (
          <form className="space-y-3" onSubmit={saveHours}>
            {!hoursConfigured && <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">Ainda não configurado. Até salvar pela primeira vez, a disponibilidade existente dos profissionais continua valendo.</p>}
            <div className="space-y-3">
              {hours.map((day) => <div key={day.day_of_week} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(130px,1fr)_auto_1fr_1fr] sm:items-center">
                <span className="text-sm font-medium">{weekdays[day.day_of_week]}</span>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={day.is_closed} onChange={(event) => setHours((current) => current.map((item) => item.day_of_week === day.day_of_week ? { ...item, is_closed: event.target.checked } : item))} /> Fechado</label>
                {!day.is_closed ? <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-xs text-muted-foreground">Abre<Input type="time" required value={day.open_time} onChange={(event) => setHours((current) => current.map((item) => item.day_of_week === day.day_of_week ? { ...item, open_time: event.target.value } : item))} /></label>
                  <label className="space-y-1 text-xs text-muted-foreground">Fecha<Input type="time" required value={day.close_time} onChange={(event) => setHours((current) => current.map((item) => item.day_of_week === day.day_of_week ? { ...item, close_time: event.target.value } : item))} /></label>
                  <label className="space-y-1 text-xs text-muted-foreground">Início do intervalo<Input type="time" value={day.break_start} onChange={(event) => setHours((current) => current.map((item) => item.day_of_week === day.day_of_week ? { ...item, break_start: event.target.value } : item))} /></label>
                  <label className="space-y-1 text-xs text-muted-foreground">Fim do intervalo<Input type="time" value={day.break_end} onChange={(event) => setHours((current) => current.map((item) => item.day_of_week === day.day_of_week ? { ...item, break_end: event.target.value } : item))} /></label>
                </div> : <span className="text-sm text-muted-foreground sm:col-span-2">Barbearia fechada</span>}
              </div>)}
            </div>
            <Button type="submit" disabled={hoursQuery.isFetching}>Salvar horários gerais</Button>
          </form>
        )}
      </Panel>
    </div>
  </>;
}
