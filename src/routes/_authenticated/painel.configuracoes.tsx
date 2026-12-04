import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { PageHeader, Panel } from "@/components/barber/ui";
import { myShopQuery, slugify } from "@/lib/my-shop";
import { updateMyShop } from "@/lib/shop-settings.functions";
import { createMyShop } from "@/lib/barbershop-onboarding.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/painel/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações — BarberCircuit" }, { name: "description", content: "Dados oficiais, identidade visual e funcionamento da barbearia." }, { property: "og:title", content: "Configurações — BarberCircuit" }, { property: "og:description", content: "Dados oficiais, identidade visual e funcionamento da barbearia." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Config,
});

function Config() {
  const { data: shop, isPending, error } = useQuery(myShopQuery);
  const [form, setForm] = useState({ name: "", address: "", phone: "", slug: "", slogan: "", logo_url: "", cover_image_url: "", public_hours_text: "" });
  const [onboardingForm, setOnboardingForm] = useState({ name: "", address: "", phone: "", slug: "" });
  const [onboardingSlugEdited, setOnboardingSlugEdited] = useState(false);
  const [slugEdited, setSlugEdited] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoInputKey, setLogoInputKey] = useState(0);
  const qc = useQueryClient();
  const save = useServerFn(updateMyShop);
  const createShop = useServerFn(createMyShop);
  const createMutation = useMutation({
    mutationFn: createShop,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["my-shop"] });
      toast.success("Barbearia criada! Seu link público já está disponível.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível criar sua barbearia."),
  });

  useEffect(() => {
    if (shop) setForm({ name: shop.name, address: shop.address ?? "", phone: shop.phone ?? "", slug: shop.slug, slogan: shop.slogan ?? "", logo_url: shop.logo_url ?? "", cover_image_url: shop.cover_image_url ?? "", public_hours_text: shop.public_hours_text ?? "" });
  }, [shop]);

  const publicUrl = useMemo(() => typeof window !== "undefined" ? `${window.location.origin}/b/${form.slug}` : `/b/${form.slug}`, [form.slug]);
  const saveMutation = useMutation({
    mutationFn: save,
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["my-shop"] }); toast.success("Dados da barbearia atualizados."); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar."),
  });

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

  async function uploadCover(file?: File) {
    if (!file || !shop) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) { toast.error("Use uma imagem PNG, JPG ou WebP."); setLogoInputKey((key) => key + 1); return; }
    if (file.size > 2 * 1024 * 1024) { toast.error("A foto de capa deve ter no máximo 2 MB."); setLogoInputKey((key) => key + 1); return; }
    setLogoBusy(true);
    try {
      const path = `${shop.id}/cover`;
      const { error: uploadError } = await supabase.storage.from("barbershop-logos").upload(path, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from("barbershop-logos").getPublicUrl(path);
      const coverUrl = `${data.publicUrl}?v=${Date.now()}`;
      await save({ data: { ...form, cover_image_url: coverUrl } });
      setForm((current) => ({ ...current, cover_image_url: coverUrl }));
      await qc.invalidateQueries({ queryKey: ["my-shop"] });
      toast.success("Foto da barbearia atualizada.");
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : "Não foi possível enviar a foto de capa."); }
    finally { setLogoBusy(false); setLogoInputKey((key) => key + 1); }
  }

  async function removeCover() {
    if (!shop) return;
    setLogoBusy(true);
    try {
      const { error: removeError } = await supabase.storage.from("barbershop-logos").remove([`${shop.id}/cover`]);
      if (removeError) throw removeError;
      await save({ data: { ...form, cover_image_url: "" } });
      setForm((current) => ({ ...current, cover_image_url: "" }));
      await qc.invalidateQueries({ queryKey: ["my-shop"] });
      toast.success("Foto de capa removida.");
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : "Não foi possível remover a foto de capa."); }
    finally { setLogoBusy(false); }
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
  if (!shop) return <>
    <PageHeader demo={false} title="Configure sua barbearia" subtitle="Crie o cadastro do seu estabelecimento para gerar seu link público exclusivo." />
    <div className="mx-auto max-w-2xl">
      <Panel title="Dados iniciais da barbearia">
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); createMutation.mutate({ data: onboardingForm }); }}>
          <p className="text-sm text-muted-foreground">Essas informações identificam seu estabelecimento. Depois de criar, você poderá completar sua identidade visual, cadastrar serviços, profissionais e horários.</p>
          <div className="space-y-1.5">
            <Label htmlFor="onboarding-shop-name">Nome da barbearia</Label>
            <Input id="onboarding-shop-name" required minLength={2} maxLength={100} autoFocus value={onboardingForm.name} onChange={(event) => setOnboardingForm((current) => ({ ...current, name: event.target.value, slug: onboardingSlugEdited ? current.slug : slugify(event.target.value) }))} placeholder="Ex.: Barbearia Central" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="onboarding-shop-slug">Link exclusivo da barbearia</Label>
            <Input id="onboarding-shop-slug" required minLength={3} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={onboardingForm.slug} onChange={(event) => { setOnboardingSlugEdited(true); setOnboardingForm((current) => ({ ...current, slug: slugify(event.target.value) })); }} placeholder="barbearia-central" />
            <p className="text-xs text-muted-foreground">Use letras minúsculas, números e hífens. O identificador precisa ser exclusivo.</p>
          </div>
          <div className="rounded-lg bg-secondary p-3">
            <div className="text-xs uppercase text-muted-foreground">Prévia do link público</div>
            <div className="mt-1 break-all text-sm">{typeof window !== "undefined" ? window.location.origin : ""}/b/{onboardingForm.slug || "seu-link"}</div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="onboarding-shop-address">Endereço (opcional)</Label>
            <Input id="onboarding-shop-address" maxLength={200} value={onboardingForm.address} onChange={(event) => setOnboardingForm((current) => ({ ...current, address: event.target.value }))} placeholder="Rua, número e bairro" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="onboarding-shop-phone">Telefone / WhatsApp (opcional)</Label>
            <Input id="onboarding-shop-phone" maxLength={30} value={onboardingForm.phone} onChange={(event) => setOnboardingForm((current) => ({ ...current, phone: event.target.value }))} placeholder="(00) 00000-0000" />
          </div>
          <Button type="submit" disabled={createMutation.isPending || onboardingForm.slug.length < 3}>
            {createMutation.isPending ? "Criando barbearia..." : "Criar minha barbearia"}
          </Button>
        </form>
      </Panel>
    </div>
  </>;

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
      <Panel title="Foto da barbearia">
        <div className="space-y-4">
          {form.cover_image_url ? <img src={form.cover_image_url} alt="Foto de capa da barbearia" className="h-44 w-full rounded-xl border object-cover" /> : <div className="grid h-44 w-full place-items-center rounded-xl border border-dashed text-muted-foreground"><ImagePlus className="h-8 w-8" /></div>}
          <p className="text-sm text-muted-foreground">Escolha uma foto horizontal que mostre o ambiente da barbearia. PNG, JPG ou WebP, até 2 MB.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={logoBusy} onClick={() => document.getElementById("shop-cover-file")?.click()}>{logoBusy ? "Enviando..." : "Escolher foto"}</Button>
            {form.cover_image_url && <Button type="button" variant="ghost" disabled={logoBusy} onClick={removeCover}><Trash2 className="mr-2 h-4 w-4" />Remover foto</Button>}
          </div>
          <input key={logoInputKey} id="shop-cover-file" type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => uploadCover(event.target.files?.[0])} />
        </div>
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
      <Panel title="Horário de funcionamento">
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); saveMutation.mutate({ data: form }); }}>
          <p className="text-sm text-muted-foreground">Escreva de forma simples os horários da barbearia, incluindo finais de semana e feriados. Essas informações aparecem na página pública apenas para orientar os clientes. Os agendamentos seguem exclusivamente a disponibilidade do profissional selecionado.</p>
          <Textarea
            id="shop-public-hours"
            rows={6}
            maxLength={2000}
            value={form.public_hours_text}
            onChange={(event) => setForm((current) => ({ ...current, public_hours_text: event.target.value }))}
            placeholder={"Segunda a sexta: das 12:00 às 20:00.\nSábados: das 09:00 às 18:00.\nDomingos: fechado.\nFeriados: das 09:00 às 13:00."}
            aria-label="Horário de funcionamento da barbearia"
          />
          <p className="text-xs text-muted-foreground">Até 2.000 caracteres. Use uma linha para cada informação, se preferir.</p>
          <Button type="submit" disabled={saveMutation.isPending}>{saveMutation.isPending ? "Salvando..." : "Salvar horário de funcionamento"}</Button>
        </form>
      </Panel>
    </div>
    <div className="mt-4">
      <Panel title="Zona de perigo">
        <div className="space-y-3">
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
            <h3 className="font-medium text-destructive">Solicitar exclusão da conta e da barbearia</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Se deseja encerrar sua conta, envie uma solicitação ao suporte pelo e-mail oficial.
              A equipe verificará sua identidade, os dados vinculados e eventuais obrigações legais de retenção
              antes de realizar qualquer exclusão. O envio do e-mail não apaga sua conta automaticamente.
            </p>
          </div>
          <a
            href="mailto:barbercircuit@gmail.com?subject=Solicita%C3%A7%C3%A3o%20de%20exclus%C3%A3o%20da%20conta%20e%20barbearia"
            className="inline-flex min-h-10 items-center justify-center rounded-md bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground shadow-sm transition-colors hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Solicitar exclusão por e-mail
          </a>
          <p className="text-xs text-muted-foreground">
            Nenhum dado é removido ao clicar. A exclusão só poderá ocorrer após análise e confirmação segura da solicitação.
          </p>
        </div>
      </Panel>
    </div>
  </>;
}
