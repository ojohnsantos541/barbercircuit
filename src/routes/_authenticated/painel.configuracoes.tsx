import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FunctionsHttpError } from "@supabase/supabase-js";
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

type DeletionPreview = {
  shop: { name: string; slug: string };
  records: {
    barbers: number; services: number; customers: number; appointments: number;
    appointment_history: number; status_history: number; expenses: number; notifications: number;
    weekly_shop_hours: number; weekly_barber_hours: number; daily_barber_availability: number;
    barber_time_blocks: number; support_tickets: number; support_messages: number; support_attachments: number;
  };
  files: { barber_photos: number; service_photos: number; shop_brand_images: number; support_attachments: number };
  blockers: Array<{ code: string; title: string; description: string; count: number }>;
  warnings: Array<{ code: string; title: string; description: string; count: number }>;
  is_read_only: true;
};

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
  const previewDeletionMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("preview_my_barbershop_deletion");
      if (error) throw error;
      return data as unknown as DeletionPreview;
    },
    onError: (cause) => toast.error(cause instanceof Error ? cause.message : "Não foi possível gerar a prévia."),
  });

  const deletionRequestMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("request_my_barbershop_deletion");
      if (error) throw error;
      return data;
    },
    onSuccess: () => toast.success("Solicitação registrada. Nossa equipe fará a verificação antes de qualquer exclusão."),
    onError: (cause) => toast.error(cause instanceof Error ? cause.message : "Não foi possível registrar a solicitação."),
  });

  const executeDeletionMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("execute-account-deletion", { body: {} });
      if (error) {
        let serverError = "";
        let code = "";
        let status = 0;
        if (error instanceof FunctionsHttpError && error.context instanceof Response) {
          status = error.context.status;
          try {
            const body: unknown = await error.context.clone().json();
            if (body && typeof body === "object") {
              if ("error" in body && typeof body.error === "string") serverError = body.error.trim();
              if ("code" in body && typeof body.code === "string") code = body.code;
            }
          } catch {
            // Respostas vazias ou não JSON usam a mensagem segura pelo status.
          }
        }
        if (code === "RECENT_AUTH_REQUIRED") {
          throw new Error("Para confirmar a exclusão, saia da conta e entre novamente. Depois, confirme a exclusão em até 10 minutos após entrar.");
        }
        if (code === "INVALID_SESSION" || status === 401) {
          throw new Error("Sua sessão é inválida ou expirou. Saia da conta e entre novamente antes de confirmar a exclusão.");
        }
        const knownMessages: Record<string, string> = {
          "No open deletion request was found.": "Nenhuma solicitação de exclusão aberta foi encontrada. Registre a solicitação antes de confirmar a exclusão.",
          "Could not start the deletion request.": "Não foi possível iniciar a exclusão. Tente novamente mais tarde.",
          "Deletion stopped safely and requires review before it can continue.": "A exclusão foi interrompida e precisa de revisão pela equipe antes de continuar. Entre em contato com o suporte.",
          "Server configuration is incomplete.": "O serviço de exclusão está indisponível. Entre em contato com o suporte.",
          "Method not allowed.": "Não foi possível enviar a confirmação de exclusão. Tente novamente mais tarde.",
        };
        // Não exibe mensagens que possam conter credenciais ou tokens.
        const safeServerError = serverError.length <= 300 && !/bearer|token|jwt|secret|eyJ[a-zA-Z0-9_-]*\./i.test(serverError) ? serverError : "";
        const fallback = status === 403 ? "Você não tem permissão para concluir esta exclusão. Entre em contato com o suporte."
          : status === 429 ? "Muitas tentativas de exclusão. Aguarde alguns minutos antes de tentar novamente."
          : "Não foi possível concluir a exclusão. Tente novamente mais tarde ou entre em contato com o suporte.";
        throw new Error(knownMessages[serverError] || safeServerError || fallback);
      }
      if (data?.error) throw new Error(String(data.error));
      return data;
    },
    onSuccess: async () => {
      toast.success("Exclusão concluída. Sua conta e sua barbearia foram removidas.");
      await supabase.auth.signOut();
      window.location.assign("/");
    },
    onError: (cause) => toast.error(cause instanceof Error ? cause.message : "Não foi possível concluir a exclusão."),
  });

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
      <div className="mt-4 lg:col-span-2">
        <Panel title="Zona de perigo">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Antes de solicitar a exclusão, consulte o inventário de dados e arquivos vinculados à barbearia. A prévia é somente leitura e não altera nenhum registro.
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={previewDeletionMutation.isPending}
              onClick={() => previewDeletionMutation.mutate()}
            >
              {previewDeletionMutation.isPending ? "Consultando dados..." : "Gerar prévia de exclusão"}
            </Button>
            {previewDeletionMutation.data && (
              <div className="space-y-4 rounded-xl border border-border bg-background p-4">
                <div>
                  <h3 className="font-semibold">Inventário de {previewDeletionMutation.data.shop.name}</h3>
                  <p className="text-xs text-muted-foreground">Consulta somente leitura. Nenhum dado foi apagado ou alterado.</p>
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-medium">Registros encontrados</h4>
                  <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                    <div>Barbeiros: <strong>{previewDeletionMutation.data.records.barbers}</strong></div>
                    <div>Serviços: <strong>{previewDeletionMutation.data.records.services}</strong></div>
                    <div>Clientes: <strong>{previewDeletionMutation.data.records.customers}</strong></div>
                    <div>Agendamentos: <strong>{previewDeletionMutation.data.records.appointments}</strong></div>
                    <div>Histórico de agendamentos: <strong>{previewDeletionMutation.data.records.appointment_history}</strong></div>
                    <div>Despesas: <strong>{previewDeletionMutation.data.records.expenses}</strong></div>
                    <div>Notificações: <strong>{previewDeletionMutation.data.records.notifications}</strong></div>
                    <div>Horários e bloqueios: <strong>{previewDeletionMutation.data.records.weekly_shop_hours + previewDeletionMutation.data.records.weekly_barber_hours + previewDeletionMutation.data.records.daily_barber_availability + previewDeletionMutation.data.records.barber_time_blocks}</strong></div>
                    <div>Chamados de suporte: <strong>{previewDeletionMutation.data.records.support_tickets}</strong></div>
                    <div>Mensagens de suporte: <strong>{previewDeletionMutation.data.records.support_messages}</strong></div>
                  </div>
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-medium">Arquivos armazenados</h4>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>Fotos de barbeiros: <strong>{previewDeletionMutation.data.files.barber_photos}</strong></div>
                    <div>Fotos de serviços: <strong>{previewDeletionMutation.data.files.service_photos}</strong></div>
                    <div>Logotipo e capa: <strong>{previewDeletionMutation.data.files.shop_brand_images}</strong></div>
                    <div>Anexos de suporte: <strong>{previewDeletionMutation.data.files.support_attachments}</strong></div>
                  </div>
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-medium">Bloqueios técnicos</h4>
                  {previewDeletionMutation.data.blockers.length ? (
                    <ul className="space-y-2 text-sm text-destructive">
                      {previewDeletionMutation.data.blockers.map((item) => <li key={item.code}><strong>{item.title} ({item.count})</strong><p className="text-muted-foreground">{item.description}</p></li>)}
                    </ul>
                  ) : <p className="text-sm text-muted-foreground">Nenhum dos bloqueios técnicos mapeados foi encontrado nesta consulta.</p>}
                </div>
                {previewDeletionMutation.data.warnings.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-sm font-medium">Revisões necessárias antes de excluir</h4>
                    <ul className="space-y-2 text-sm text-muted-foreground">
                      {previewDeletionMutation.data.warnings.map((item) => <li key={item.code}><strong>{item.title} ({item.count})</strong><p>{item.description}</p></li>)}
                    </ul>
                  </div>
                )}
              </div>
            )}
            <div className="border-t border-border pt-4">
              <p className="mb-3 text-sm text-muted-foreground">
                Primeiro registre a solicitação. Depois, saia da conta e entre novamente para confirmar sua identidade. A confirmação final exige uma sessão recente e remove a conta e os dados da barbearia.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={deletionRequestMutation.isPending}
                  onClick={() => {
                    if (window.confirm("Deseja registrar uma solicitação de exclusão da sua conta e barbearia? Nenhum dado será apagado nesta etapa.")) {
                      deletionRequestMutation.mutate();
                    }
                  }}
                >
                  {deletionRequestMutation.isPending ? "Registrando solicitação..." : "1. Registrar solicitação"}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={executeDeletionMutation.isPending}
                  onClick={() => {
                    const confirmation = window.prompt(`Esta ação é definitiva. Digite exatamente "${shop.name}" para excluir a conta e a barbearia.`);
                    if (confirmation === null) return;
                    if (confirmation.trim() !== shop.name) {
                      toast.error("O nome digitado não corresponde ao nome da barbearia.");
                      return;
                    }
                    if (window.confirm("CONFIRMAÇÃO FINAL: todos os dados operacionais e arquivos da barbearia serão removidos, a conta será encerrada e alguns registros de auditoria poderão permanecer anonimizados. Deseja continuar?")) {
                      executeDeletionMutation.mutate();
                    }
                  }}
                >
                  {executeDeletionMutation.isPending ? "Excluindo dados..." : "2. Confirmar exclusão definitiva"}
                </Button>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  </>;
}
