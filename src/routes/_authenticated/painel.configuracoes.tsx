import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { AlertTriangle, ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { PageHeader, Panel } from "@/components/barber/ui";
import { myShopQuery, slugify } from "@/lib/my-shop";
import { updateMyShop } from "@/lib/shop-settings.functions";
import { createMyShop } from "@/lib/barbershop-onboarding.functions";
import { supabase } from "@/integrations/supabase/client";
import { getBarbershopBrandUrl } from "@/lib/barbershop-brand";
import { lookupBarbershopCep } from "@/lib/shop-location.functions";

export const Route = createFileRoute("/_authenticated/painel/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações — BarberCircuit" }, { name: "description", content: "Dados oficiais, identidade visual e funcionamento da barbearia." }, { property: "og:title", content: "Configurações — BarberCircuit" }, { property: "og:description", content: "Dados oficiais, identidade visual e funcionamento da barbearia." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Config,
});

function Config() {
  const { data: shop, isPending, error } = useQuery(myShopQuery);
  const [form, setForm] = useState({ name: "", cep: "", city: "", state: "", address: "", number: "", phone: "", slug: "", slogan: "", logo_url: "", cover_image_url: "", public_hours_text: "" });
  const [onboardingForm, setOnboardingForm] = useState({ name: "", cep: "", city: "", state: "", address: "", number: "", phone: "", slug: "" });
  const [onboardingSlugEdited, setOnboardingSlugEdited] = useState(false);
  const [slugEdited, setSlugEdited] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoInputKey, setLogoInputKey] = useState(0);
  const [deletionPassword, setDeletionPassword] = useState("");
  const [showDeletionPassword, setShowDeletionPassword] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletionAuth, setDeletionAuth] = useState<{ email: string; googleOnly: boolean } | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpResendSeconds, setOtpResendSeconds] = useState(0);
  const qc = useQueryClient();
  const save = useServerFn(updateMyShop);
  const createShop = useServerFn(createMyShop);
  const lookupCep = useServerFn(lookupBarbershopCep);
  const [cepLookupBusy, setCepLookupBusy] = useState(false);

  async function fillShopLocation(target: "onboarding" | "settings", value: string) {
    const cep = value.replace(/\D/g, "");
    if (cep.length !== 8) return;
    setCepLookupBusy(true);
    try {
      const location = await lookupCep({ data: { cep } });
      const address = [location.street, location.neighborhood, `${location.city} - ${location.state}`].filter(Boolean).join(", ");
      if (target === "onboarding") {
        setOnboardingForm((current) => ({ ...current, cep: location.cep, city: location.city, state: location.state, address: address || current.address }));
      } else {
        setForm((current) => ({ ...current, cep: location.cep, city: location.city, state: location.state, address: address || current.address }));
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível consultar o CEP.");
    } finally {
      setCepLookupBusy(false);
    }
  }
  const createMutation = useMutation({
    mutationFn: createShop,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["my-shop"] });
      toast.success("Barbearia criada! Seu link público já está disponível.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível criar sua barbearia."),
  });

  useEffect(() => {
    if (shop) setForm({ name: shop.name, cep: shop.cep ?? "", city: shop.city ?? "", state: shop.state ?? "", address: shop.address ?? "", number: shop.address_number ?? "", phone: shop.phone ?? "", slug: shop.slug, slogan: shop.slogan ?? "", logo_url: shop.logo_url ?? "", cover_image_url: shop.cover_image_url ?? "", public_hours_text: shop.public_hours_text ?? "" });
  }, [shop]);

  const publicUrl = useMemo(() => typeof window !== "undefined" ? `${window.location.origin}/b/${form.slug}` : `/b/${form.slug}`, [form.slug]);
  useEffect(() => {
    let active = true;

    async function loadDeletionAuth() {
      const { data, error } = await supabase.auth.getUser();
      if (!active || error || !data.user?.email) return;

      const providers = new Set<string>([
        ...(data.user.app_metadata?.providers ?? []),
        ...(data.user.identities ?? []).map((identity) => identity.provider),
      ]);

      setDeletionAuth({
        email: data.user.email,
        googleOnly: providers.has("google") && !providers.has("email"),
      });
    }

    void loadDeletionAuth();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (otpResendSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setOtpResendSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [otpResendSeconds]);

  async function sendDeletionOtp() {
    if (!deletionAuth?.email || otpSending || otpResendSeconds > 0) return;

    setOtpSending(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: deletionAuth.email,
        options: { shouldCreateUser: false },
      });

      if (error) {
        toast.error("Não foi possível enviar o código. Confira seu e-mail e tente novamente.");
        return;
      }

      setOtpSent(true);
      setOtpCode("");
      setOtpResendSeconds(60);
      toast.success("Código de confirmação enviado. Verifique sua caixa de entrada e, se não encontrar, confira também o Spam ou Lixo eletrônico.");
    } catch {
      toast.error("Não foi possível enviar o código. Tente novamente.");
    } finally {
      setOtpSending(false);
    }
  }

  const executeDeletionMutation = useMutation({
    retry: false,
    mutationFn: async (credentials: { method: "password" | "otp"; value: string }) => {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user?.email) {
        throw new Error("Não foi possível confirmar sua conta. Entre novamente e tente mais uma vez.");
      }

      const originalUserId = userData.user.id;
      let freshAccessToken: string;

      if (credentials.method === "password") {
        const { data: reauthData, error: reauthError } = await supabase.auth.signInWithPassword({
          email: userData.user.email,
          password: credentials.value,
        });

        if (reauthError || !reauthData.session || reauthData.user?.id !== originalUserId) {
          throw new Error("Senha incorreta ou não foi possível confirmar sua identidade. Nenhum dado foi excluído.");
        }
        freshAccessToken = reauthData.session.access_token;
      } else {
        const { data: otpData, error: otpError } = await supabase.auth.verifyOtp({
          email: userData.user.email,
          token: credentials.value,
          type: "email",
        });

        if (otpError || !otpData.session || otpData.user?.id !== originalUserId) {
          throw new Error("Código incorreto ou expirado. Confira o código enviado ao seu e-mail e tente novamente.");
        }
        freshAccessToken = otpData.session.access_token;
      }

      // Create or reuse the authenticated owner's open request before invoking
      // the server-side deletion. This keeps retries safe if the network drops.
      const { data: openRequest, error: openRequestError } = await supabase
        .from("account_deletion_requests")
        .select("id")
        .eq("requester_user_id", originalUserId)
        .in("status", ["pending", "under_review"])
        .limit(1)
        .maybeSingle();

      if (openRequestError) {
        throw new Error("Não foi possível preparar a exclusão. Nenhum dado foi removido.");
      }

      if (!openRequest) {
        const { error: createRequestError } = await supabase.rpc("request_my_barbershop_deletion");
        if (createRequestError) {
          throw new Error("Não foi possível registrar a solicitação de exclusão. Nenhum dado foi removido.");
        }
      }

      const { data, error } = await supabase.functions.invoke("execute-account-deletion", {
        body: {},
        headers: { Authorization: `Bearer ${freshAccessToken}` },
      });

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
          throw new Error("Não foi possível validar sua identidade. Entre novamente e confirme a operação.");
        }
        if (code === "INVALID_SESSION" || status === 401) {
          throw new Error("Sua sessão é inválida ou expirou. Entre novamente antes de confirmar a exclusão.");
        }

        const knownMessages: Record<string, string> = {
          "No open deletion request was found.": "Nenhuma solicitação de exclusão aberta foi encontrada. Registre a solicitação antes de confirmar a exclusão.",
          "Could not start the deletion request.": "Não foi possível iniciar a exclusão. Tente novamente mais tarde.",
          "Deletion stopped safely and requires review before it can continue.": "A exclusão foi interrompida e precisa de revisão pela equipe antes de continuar. Entre em contato com o suporte.",
          "Server configuration is incomplete.": "O serviço de exclusão está indisponível. Entre em contato com o suporte.",
          "Method not allowed.": "Não foi possível enviar a confirmação de exclusão. Tente novamente mais tarde.",
        };

        const safeServerError = serverError.length <= 300 && !/bearer|token|jwt|secret|eyJ[a-zA-Z0-9_-]*\./i.test(serverError) ? serverError : "";
        const fallback = status === 403
          ? "Você não tem permissão para concluir esta exclusão. Entre em contato com o suporte."
          : status === 429
            ? "Muitas tentativas de exclusão. Aguarde alguns minutos antes de tentar novamente."
            : "Não foi possível concluir a exclusão. Tente novamente mais tarde ou entre em contato com o suporte.";

        throw new Error(knownMessages[serverError] || safeServerError || fallback);
      }

      if (data?.success !== true) {
        throw new Error("Não foi possível confirmar a conclusão da exclusão. Entre em contato com o suporte antes de tentar novamente.");
      }
      return data;
    },
    onSuccess: async () => {
      toast.success("Exclusão concluída. Sua conta e sua barbearia foram removidas.");
      await supabase.auth.signOut();
      window.location.assign("/");
    },
    onError: (cause) => toast.error(cause instanceof Error ? cause.message : "Não foi possível concluir a exclusão."),
    onSettled: () => {
      setDeletionPassword("");
      setOtpCode("");
    },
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
      const logoPath = `${shop.id}/logo`;
      await save({ data: { ...form, logo_url: logoPath } });
      setForm((current) => ({ ...current, logo_url: logoPath }));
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
      const coverPath = `${shop.id}/cover`;
      await save({ data: { ...form, cover_image_url: coverPath } });
      setForm((current) => ({ ...current, cover_image_url: coverPath }));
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
            <Label htmlFor="onboarding-shop-cep">CEP</Label>
            <Input id="onboarding-shop-cep" required inputMode="numeric" autoComplete="postal-code" maxLength={9} value={onboardingForm.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")} onChange={(event) => { const cep = event.target.value.replace(/\D/g, "").slice(0, 8); setOnboardingForm((current) => ({ ...current, cep, ...(cep !== current.cep ? { city: "", state: "", address: "" } : {}) })); }} onBlur={(event) => void fillShopLocation("onboarding", event.target.value)} placeholder="00000-000" />
            {onboardingForm.city && <p className="text-xs text-muted-foreground">{onboardingForm.city} - {onboardingForm.state}{cepLookupBusy ? " · Consultando..." : " · Fuso horário identificado automaticamente"}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="onboarding-shop-address">Endereço</Label>
            <Input id="onboarding-shop-address" maxLength={200} value={onboardingForm.address} onChange={(event) => setOnboardingForm((current) => ({ ...current, address: event.target.value }))} placeholder="Rua e bairro" />
            <Label htmlFor="onboarding-shop-number">Número</Label>
            <Input id="onboarding-shop-number" maxLength={20} value={onboardingForm.number} onChange={(event) => setOnboardingForm((current) => ({ ...current, number: event.target.value }))} placeholder="Número do imóvel" />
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

  const logoPreviewUrl = getBarbershopBrandUrl(form.logo_url, shop.id, "logo");
  const coverPreviewUrl = getBarbershopBrandUrl(form.cover_image_url, shop.id, "cover");

  return <>
    <PageHeader demo={false} title="Configurações" subtitle="Identidade, contato e horários gerais da sua barbearia" />
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Identidade e contato">
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); saveMutation.mutate({ data: form }); }}>
          <div className="space-y-1.5"><Label htmlFor="shop-name">Nome da barbearia</Label><Input id="shop-name" required minLength={2} maxLength={100} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value, slug: slugEdited ? current.slug : slugify(event.target.value) }))} /></div>
          <div className="space-y-1.5"><Label htmlFor="shop-slogan">Slogan</Label><Input id="shop-slogan" maxLength={120} placeholder="Ex.: Seu estilo, nossa tradição" value={form.slogan} onChange={(event) => setForm((current) => ({ ...current, slogan: event.target.value }))} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="shop-cep">CEP</Label>
            <Input id="shop-cep" inputMode="numeric" autoComplete="postal-code" maxLength={9} value={form.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")} onChange={(event) => { const cep = event.target.value.replace(/\D/g, "").slice(0, 8); setForm((current) => ({ ...current, cep, ...(cep !== current.cep ? { city: "", state: "", address: "" } : {}) })); }} onBlur={(event) => void fillShopLocation("settings", event.target.value)} placeholder="00000-000" />
            {form.city && <p className="text-xs text-muted-foreground">{form.city} - {form.state}{cepLookupBusy ? " · Consultando..." : " · Fuso horário identificado automaticamente"}</p>}
          </div>
          <div className="grid grid-cols-[1fr_110px] gap-3"><div className="space-y-1.5"><Label htmlFor="shop-address">Endereço</Label><Input id="shop-address" maxLength={200} value={form.address} onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="shop-number">Número</Label><Input id="shop-number" maxLength={20} value={form.number} onChange={(event) => setForm((current) => ({ ...current, number: event.target.value }))} placeholder="Nº" /></div></div>
          <div className="space-y-1.5"><Label htmlFor="shop-phone">Telefone / WhatsApp</Label><Input id="shop-phone" maxLength={30} value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} /></div>
          <div className="space-y-1.5"><Label htmlFor="shop-slug">Identificador do agendamento</Label><Input id="shop-slug" required minLength={3} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} onChange={(event) => { setSlugEdited(true); setForm((current) => ({ ...current, slug: slugify(event.target.value) })); }} /><p className="text-xs text-muted-foreground">Use letras minúsculas, números e hífens. Deve ser exclusivo.</p></div>
          <div className="rounded-lg bg-secondary p-3"><div className="text-xs uppercase text-muted-foreground">Link público</div><div className="mt-1 break-all text-sm">{publicUrl}</div></div>
          <Button type="submit" disabled={saveMutation.isPending}>{saveMutation.isPending ? "Salvando..." : "Salvar alterações"}</Button>
        </form>
      </Panel>
      <Panel title="Foto da barbearia">
        <div className="space-y-4">
          {coverPreviewUrl ? <img src={coverPreviewUrl} alt="Foto de capa da barbearia" className="h-44 w-full rounded-xl border object-cover" /> : <div className="grid h-44 w-full place-items-center rounded-xl border border-dashed text-muted-foreground"><ImagePlus className="h-8 w-8" /></div>}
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
          {logoPreviewUrl ? <img src={logoPreviewUrl} alt="Logotipo da barbearia" className="h-28 w-28 rounded-xl border bg-white object-contain p-2" /> : <div className="grid h-28 w-28 place-items-center rounded-xl border border-dashed text-muted-foreground"><ImagePlus className="h-8 w-8" /></div>}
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
            <div className="border-t border-border pt-4">
              <div className="mb-4 space-y-2 text-sm text-muted-foreground">
                <p>
                  Para excluir sua conta e sua barbearia permanentemente, confirme a operação e valide sua identidade.
                  Os registros necessários de auditoria serão preservados conforme a política de retenção.
                </p>
              </div>

              {!showDeletionPassword ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={executeDeletionMutation.isPending}
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  Excluir conta e barbearia definitivamente
                </Button>
              ) : (
                <div className="w-full max-w-sm space-y-4">
                  {!deletionAuth ? (
                    <p className="text-sm text-muted-foreground">Verificando os dados da sua conta...</p>
                  ) : deletionAuth.googleOnly ? (
                    <>
                      <div className="rounded-lg border border-border bg-secondary p-3">
                        <p className="text-sm font-medium">Sua conta foi criada via Google.</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Para confirmar a exclusão com segurança, enviaremos um código de 8 dígitos para seu e-mail:
                        </p>
                        <p className="mt-2 break-all text-sm font-medium">{deletionAuth.email}</p>
                      </div>

                      {!otpSent ? (
                        <Button type="button" variant="outline" disabled={otpSending} onClick={sendDeletionOtp}>
                          {otpSending ? "Enviando código..." : "Enviar código de confirmação"}
                        </Button>
                      ) : (
                        <>
                          <div className="space-y-1.5">
                            <Label htmlFor="deletion-otp">Código de confirmação</Label>
                            <Input
                              id="deletion-otp"
                              type="text"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              maxLength={8}
                              pattern="[0-9]{8}"
                              placeholder="Digite os 8 dígitos"
                              value={otpCode}
                              disabled={executeDeletionMutation.isPending}
                              onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, "").slice(0, 8))}
                              autoFocus
                            />
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="destructive"
                              disabled={executeDeletionMutation.isPending || otpCode.length !== 8}
                              onClick={() => executeDeletionMutation.mutate({ method: "otp", value: otpCode })}
                            >
                              {executeDeletionMutation.isPending ? "Excluindo dados..." : "Confirmar exclusão definitivamente"}
                            </Button>

                            <Button
                              type="button"
                              variant="outline"
                              disabled={otpSending || otpResendSeconds > 0 || executeDeletionMutation.isPending}
                              onClick={sendDeletionOtp}
                            >
                              {otpResendSeconds > 0 ? `Reenviar em ${otpResendSeconds}s` : "Reenviar código"}
                            </Button>
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="deletion-password">Digite sua senha para confirmar</Label>
                        <Input
                          id="deletion-password"
                          type="password"
                          autoComplete="current-password"
                          value={deletionPassword}
                          disabled={executeDeletionMutation.isPending}
                          onChange={(event) => setDeletionPassword(event.target.value)}
                          placeholder="Digite sua senha atual"
                          autoFocus
                        />
                      </div>

                      <Button
                        type="button"
                        variant="destructive"
                        disabled={executeDeletionMutation.isPending || deletionPassword.length === 0}
                        onClick={() => executeDeletionMutation.mutate({ method: "password", value: deletionPassword })}
                      >
                        {executeDeletionMutation.isPending ? "Excluindo dados..." : "Confirmar exclusão definitivamente"}
                      </Button>
                    </>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    disabled={executeDeletionMutation.isPending || otpSending}
                    onClick={() => {
                      setShowDeletionPassword(false);
                      setDeletionPassword("");
                      setOtpCode("");
                      setOtpSent(false);
                      setOtpResendSeconds(0);
                    }}
                  >
                    Cancelar
                  </Button>
                </div>
              )}
            </div>
          </div>
        </Panel>
      </div>
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-xl">
          <AlertDialogHeader className="items-center text-center sm:items-start sm:text-left">
            <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <AlertDialogTitle>Excluir conta e barbearia?</AlertDialogTitle>
            <AlertDialogDescription>
              Você está prestes a iniciar a exclusão permanente da sua conta e da barbearia
              <strong className="text-foreground"> {shop.name}</strong>. Essa ação não pode ser desfeita.
              Os registros necessários de auditoria serão preservados conforme a política de retenção.
              Na próxima etapa, será necessário confirmar sua identidade.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                setDeletionPassword("");
                setOtpCode("");
                setOtpSent(false);
                setOtpResendSeconds(0);
                setShowDeletionPassword(true);
                setDeleteConfirmOpen(false);
              }}
            >
              Continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  </>;
}
