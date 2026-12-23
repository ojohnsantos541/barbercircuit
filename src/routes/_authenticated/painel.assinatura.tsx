import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Clock3, Copy, Crown, ExternalLink, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/barber/ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { billingPlans, billingStatusLabels } from "@/lib/billing-rules";
import { brl, dateBR } from "@/lib/format";
import { checkMyBilling, createMyCustomerChoiceSubscription, createMyPixSubscription, getMyBilling, getMyPixCode } from "@/lib/billing.functions";

export const Route = createFileRoute("/_authenticated/painel/assinatura")({
  head: () => ({ meta: [{ title: "Assinatura — BarberCircuit" }, { name: "description", content: "Consulte seu plano, pagamentos e período de teste." }] }),
  component: SubscriptionPage,
});

function SubscriptionPage() {
  const [plan, setPlan] = useState<"monthly" | "yearly">("monthly");
  const [cpfCnpj, setCpfCnpj] = useState("");
  const [requiresBillingDocument, setRequiresBillingDocument] = useState(false);
  const [changeBillingDocument, setChangeBillingDocument] = useState(false);
  const [documentType, setDocumentType] = useState<"cpf" | "cnpj">("cpf");
  const documentDigits = cpfCnpj.replace(/\D/g, "");
  const queryClient = useQueryClient();
  const getBilling = useServerFn(getMyBilling);
  const createPayment = useServerFn(createMyPixSubscription);
  const createCustomerChoicePayment = useServerFn(createMyCustomerChoiceSubscription);
  const checkPayment = useServerFn(checkMyBilling);
  const getPixCode = useServerFn(getMyPixCode);

  const billingQuery = useQuery({
    queryKey: ["my-billing"],
    queryFn: () => getBilling(),
    refetchOnWindowFocus: true,
  });
  const billing = billingQuery.data;
  const billingEnabled = billing?.billingEnabled === true;
  const customerChoiceEnabled = billing?.customerChoiceEnabled === true;
  const subscription = billing?.ready ? billing.subscription : null;
  const pendingPayment = billing?.ready
    ? billing.payments.find((payment) => ["PENDING", "OVERDUE"].includes(payment.status))
    : undefined;
  const pixQuery = useQuery({
    queryKey: ["my-billing-pix", pendingPayment?.asaas_payment_id],
    queryFn: () => getPixCode({ data: { paymentId: pendingPayment!.asaas_payment_id } }),
    enabled: billingEnabled && !customerChoiceEnabled && !subscription?.asaas_payment_link_id && Boolean(pendingPayment?.asaas_payment_id),
    staleTime: 60_000,
    retry: 1,
  });

  const createMutation = useMutation({
    mutationFn: () => createPayment({ data: { plan, cpfCnpj } }),
    onSuccess: async (result) => {
      if ("courtesy" in result && result.courtesy) toast.info("A cortesia está ativa. Nenhuma cobrança será mantida.");
      else toast.success("Solicitação enviada ao Asaas.");
      setChangeBillingDocument(false);
      setCpfCnpj("");
      await queryClient.invalidateQueries({ queryKey: ["my-billing"] });
    },
    onError: (error) => {
      if (error instanceof Error && error.message.includes("ASAAS_CUSTOMER_DOCUMENT_REQUIRED")) {
        setRequiresBillingDocument(true);
        toast.info("Só precisamos do CPF/CNPJ para completar o cadastro do titular.");
        return;
      }
      toast.error("Não foi possível iniciar a assinatura. Tente novamente em instantes.");
    },
  });
  const customerChoiceMutation = useMutation({
    mutationFn: () => createCustomerChoicePayment({ data: { plan, cpfCnpj } }),
    onSuccess: async (result) => {
      if ("courtesy" in result && result.courtesy) {
        toast.info("A cortesia está ativa. Nenhuma cobrança será mantida.");
        await queryClient.invalidateQueries({ queryKey: ["my-billing"] });
        return;
      }
      setChangeBillingDocument(false);
      setCpfCnpj("");
      await queryClient.invalidateQueries({ queryKey: ["my-billing"] });
      if ("invoiceUrl" in result && result.invoiceUrl) window.location.assign(result.invoiceUrl);
      else toast.info("Sua assinatura foi preparada. Atualize a página para abrir a fatura quando o Asaas disponibilizá-la.");
    },
    onError: (error) => {
      if (error instanceof Error && error.message.includes("ASAAS_CUSTOMER_DOCUMENT_REQUIRED")) {
        setRequiresBillingDocument(true);
        toast.info("Só precisamos do CPF/CNPJ para completar o cadastro do titular.");
        return;
      }
      toast.error("Não foi possível iniciar a contratação. Tente novamente em instantes.");
    },
  });
  const checkMutation = useMutation({
    mutationFn: () => checkPayment(),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["my-billing"] });
      if (result.checked) toast.success("Pagamento conferido.");
      else toast.info("Ainda não há uma nova confirmação. Tente novamente em alguns instantes.");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível conferir o pagamento."),
  });

  const daysRemaining = subscription
    ? Math.max(0, Math.ceil((Date.parse(subscription.trial_ends_at) - Date.now()) / 86_400_000))
    : 0;
  const access = billing?.ready ? billing.access : null;
  const statusLabel = access === "courtesy"
    ? "Plano Cortesia / Isento"
    : access === "paid"
      ? "Ativo"
      : subscription?.status === "pending" && (subscription.asaas_subscription_id || subscription.asaas_payment_link_id)
        ? "Pendente"
        : access === "trial"
          ? `Trial — ${daysRemaining} ${daysRemaining === 1 ? "dia restante" : "dias restantes"}`
          : "Acesso expirado";
  const canStart = Boolean(subscription && !subscription.asaas_subscription_id && access !== "courtesy" && access !== "paid");
  const currentPlan = subscription?.plan ? billingPlans[subscription.plan] : null;
  const hasSavedBillingDocument = Boolean(subscription?.asaas_customer_id) && !requiresBillingDocument && !changeBillingDocument;

  const copyPix = async () => {
    const payload = pixQuery.data?.payload;
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload);
      toast.success("Código Pix copiado.");
    } catch {
      toast.error("Não foi possível copiar automaticamente. Selecione e copie o código Pix.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader demo={false} title="Assinatura" subtitle="Gerencie seu plano e acompanhe os pagamentos da barbearia." />
      {billing?.billingEnabled === false && (
        <Alert>
          <ShieldCheck className="size-4" />
          <AlertTitle>Assinaturas em preparação</AlertTitle>
          <AlertDescription>O módulo de pagamentos está sendo configurado. A contratação e a consulta de pagamentos serão liberadas quando a integração estiver pronta.</AlertDescription>
        </Alert>
      )}

      {billingQuery.isPending && <div className="panel p-8 text-center text-sm text-muted-foreground">Carregando informações da assinatura...</div>}
      {billingQuery.error && (
        <Alert variant="destructive">
          <AlertTitle>Não foi possível consultar sua assinatura</AlertTitle>
          <AlertDescription>{billingQuery.error instanceof Error ? billingQuery.error.message : "Tente novamente."}</AlertDescription>
        </Alert>
      )}
      {billing?.ready === false && (
        <Alert variant="destructive">
          <AlertTitle>Assinaturas aguardando configuração</AlertTitle>
          <AlertDescription>A estrutura de cobrança ainda não está disponível. Atualize a página ou fale com o suporte.</AlertDescription>
        </Alert>
      )}

      {billing?.ready && subscription && (
        <>
          <Card className="border-primary/30 bg-gradient-to-br from-card to-primary/5">
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="flex items-start gap-3">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Crown className="size-5" /></div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Status atual · {billing.shopName}</p>
                  <h2 className="mt-1 font-display text-2xl font-semibold">{statusLabel}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {access === "courtesy"
                      ? subscription.courtesy_until ? `Cortesia válida até ${new Date(subscription.courtesy_until).toLocaleDateString("pt-BR")}` : "Acesso concedido sem cobrança por prazo indeterminado."
                      : access === "paid"
                        ? `Acesso pago até ${subscription.paid_until ? new Date(subscription.paid_until).toLocaleDateString("pt-BR") : "—"}`
                        : access === "trial"
                          ? `Seu período de teste termina em ${new Date(subscription.trial_ends_at).toLocaleDateString("pt-BR")}.`
                          : "Escolha um plano para liberar novos agendamentos."}
                  </p>
                  {currentPlan && <p className="mt-1 text-xs text-muted-foreground">Plano cadastrado: {currentPlan.label}</p>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void billingQuery.refetch()} disabled={billingQuery.isFetching}><RefreshCw className="mr-2 size-4" />Atualizar</Button>
                {billingEnabled && subscription.asaas_subscription_id && access !== "paid" && access !== "courtesy" && <Button onClick={() => checkMutation.mutate()} disabled={checkMutation.isPending}><CheckCircle2 className="mr-2 size-4" />{checkMutation.isPending ? "Conferindo..." : "Já paguei / Verificar status"}</Button>}
              </div>
            </CardContent>
          </Card>

          {access === "expired" && (
            <Alert variant="destructive">
              <Clock3 className="size-4" />
              <AlertTitle>Seu período de acesso terminou</AlertTitle>
              <AlertDescription>Os dados da barbearia continuam preservados. Para liberar a criação de novos agendamentos, escolha um plano e conclua o pagamento.</AlertDescription>
            </Alert>
          )}

          {billingEnabled && access !== "courtesy" && access !== "paid" && !subscription.asaas_subscription_id && (
            <section className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold">Escolha seu plano</h2>
                <p className="mt-1 text-sm text-muted-foreground">Um único plano BarberCircuit, com cobrança mensal ou anual.</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <button type="button" onClick={() => setPlan("monthly")} aria-pressed={plan === "monthly"} className={`rounded-2xl border p-5 text-left transition-colors ${plan === "monthly" ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border bg-card hover:border-primary/50"}`}>
                  <div className="flex items-center justify-between"><span className="font-semibold">Mensal</span>{plan === "monthly" && <CheckCircle2 className="size-5 text-primary" />}</div>
                  <p className="mt-4 font-display text-3xl font-semibold">{brl(59.9)}<span className="text-sm font-normal text-muted-foreground"> / mês</span></p>
                  <p className="mt-2 text-xs text-muted-foreground">Cobrança recorrente mensal.</p>
                </button>
                <button type="button" onClick={() => setPlan("yearly")} aria-pressed={plan === "yearly"} className={`relative rounded-2xl border p-5 text-left transition-colors ${plan === "yearly" ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border bg-card hover:border-primary/50"}`}>
                  <span className="absolute right-3 top-3 rounded-full bg-primary/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-primary">Economize 2 meses · 16% OFF</span>
                  <div className="flex items-center justify-between pr-36"><span className="font-semibold">Anual</span>{plan === "yearly" && <CheckCircle2 className="size-5 text-primary" />}</div>
                  <p className="mt-4 font-display text-3xl font-semibold">{brl(599)}<span className="text-sm font-normal text-muted-foreground"> / ano</span></p>
                  <p className="mt-2 text-xs text-muted-foreground">Equivale a 10 mensalidades, com 2 meses de economia.</p>
                </button>
              </div>
              {customerChoiceEnabled ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" />Identificação do titular</CardTitle>
                    <CardDescription>Informe o CPF ou CNPJ do responsável pela assinatura. Você escolherá a forma de pagamento no ambiente seguro do Asaas.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {hasSavedBillingDocument ? (
                      <div className="rounded-xl border border-primary/20 bg-primary/5 p-3">
                        <div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="size-4 text-primary" />Documento do titular já cadastrado</div>
                        <p className="mt-1 text-xs text-muted-foreground">Vamos reutilizar o CPF/CNPJ já vinculado ao Asaas. Você não precisa digitá-lo novamente.</p>
                        <Button type="button" variant="link" className="mt-2 h-auto p-0" onClick={() => { setChangeBillingDocument(true); setCpfCnpj(""); }}>Trocar titular da cobrança</Button>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2">
                          <span className="text-sm font-medium">Quem será o titular da assinatura?</span>
                          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de documento">
                            <Button type="button" variant={documentType === "cpf" ? "default" : "outline"} onClick={() => { setDocumentType("cpf"); setCpfCnpj(""); }} aria-pressed={documentType === "cpf"}>Pessoa física · CPF</Button>
                            <Button type="button" variant={documentType === "cnpj" ? "default" : "outline"} onClick={() => { setDocumentType("cnpj"); setCpfCnpj(""); }} aria-pressed={documentType === "cnpj"}>Empresa · CNPJ</Button>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="billing-tax-id" className="text-sm font-medium">{documentType === "cpf" ? "CPF do titular" : "CNPJ da empresa"}</label>
                          <Input id="billing-tax-id" value={cpfCnpj} onChange={(event) => setCpfCnpj(event.target.value.replace(/\D/g, "").slice(0, documentType === "cpf" ? 11 : 14))} placeholder={documentType === "cpf" ? "000.000.000-00" : "00.000.000/0000-00"} inputMode="numeric" autoComplete="off" maxLength={documentType === "cpf" ? 11 : 14} />
                          <p className="text-xs text-muted-foreground">O documento identifica o titular da cobrança no Asaas.</p>
                          {changeBillingDocument && (
                            <div className="space-y-1">
                              <p className="text-xs text-muted-foreground">O cadastro existente será atualizado para as próximas cobranças. Faturas já emitidas não serão alteradas.</p>
                              <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={() => { setChangeBillingDocument(false); setCpfCnpj(""); }}>Manter titular atual</Button>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                    <div className="rounded-xl border border-primary/20 bg-primary/5 p-3">
                      <div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="size-4 text-primary" />Escolha no Asaas</div>
                      <p className="mt-1 text-xs text-muted-foreground">Na próxima etapa, o Asaas exibirá as formas de pagamento disponíveis para sua conta, como Pix, cartão e boleto. A disponibilidade pode variar conforme a conta.</p>
                    </div>
                    <Button className="w-full sm:w-auto" onClick={() => customerChoiceMutation.mutate()} disabled={!canStart || (!hasSavedBillingDocument && documentDigits.length !== (documentType === "cpf" ? 11 : 14)) || customerChoiceMutation.isPending}>
                      {customerChoiceMutation.isPending ? "Preparando pagamento..." : `Continuar para pagamento · ${brl(billingPlans[plan].cents / 100)}`}
                    </Button>
                    <p className="text-xs text-muted-foreground">A assinatura só será liberada após a confirmação do Asaas.</p>
                  </CardContent>
                </Card>
  
              ) : (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" />Identificação do titular</CardTitle>
                    <CardDescription>Informe o documento do responsável pela cobrança. O pagamento atual continua sendo via Pix.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {hasSavedBillingDocument ? (
                      <div className="rounded-xl border border-primary/20 bg-primary/5 p-3">
                        <div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="size-4 text-primary" />Documento do titular já cadastrado</div>
                        <p className="mt-1 text-xs text-muted-foreground">Vamos reutilizar o CPF/CNPJ já vinculado ao Asaas. Você não precisa digitá-lo novamente.</p>
                        <Button type="button" variant="link" className="mt-2 h-auto p-0" onClick={() => { setChangeBillingDocument(true); setCpfCnpj(""); }}>Trocar titular da cobrança</Button>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2">
                          <span className="text-sm font-medium">Quem será o titular da assinatura?</span>
                          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de documento">
                            <Button type="button" variant={documentType === "cpf" ? "default" : "outline"} onClick={() => { setDocumentType("cpf"); setCpfCnpj(""); }} aria-pressed={documentType === "cpf"}>Pessoa física · CPF</Button>
                            <Button type="button" variant={documentType === "cnpj" ? "default" : "outline"} onClick={() => { setDocumentType("cnpj"); setCpfCnpj(""); }} aria-pressed={documentType === "cnpj"}>Empresa · CNPJ</Button>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="billing-tax-id" className="text-sm font-medium">{documentType === "cpf" ? "CPF do titular" : "CNPJ da empresa"}</label>
                          <Input id="billing-tax-id" value={cpfCnpj} onChange={(event) => setCpfCnpj(event.target.value.replace(/\D/g, "").slice(0, documentType === "cpf" ? 11 : 14))} placeholder={documentType === "cpf" ? "000.000.000-00" : "00.000.000/0000-00"} inputMode="numeric" autoComplete="off" maxLength={documentType === "cpf" ? 11 : 14} />
                          <p className="text-xs text-muted-foreground">O documento identifica o titular da cobrança no Asaas.</p>
                          {changeBillingDocument && (
                            <div className="space-y-1">
                              <p className="text-xs text-muted-foreground">O cadastro existente será atualizado para as próximas cobranças. Faturas já emitidas não serão alteradas.</p>
                              <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={() => { setChangeBillingDocument(false); setCpfCnpj(""); }}>Manter titular atual</Button>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                    <div className="rounded-xl border border-primary/20 bg-primary/5 p-3">
                      <div className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="size-4 text-primary" />Pix disponível</div>
                      <p className="mt-1 text-xs text-muted-foreground">Outras formas serão disponibilizadas após a validação da integração.</p>
                    </div>
                    <Button className="w-full sm:w-auto" onClick={() => createMutation.mutate()} disabled={!canStart || (!hasSavedBillingDocument && documentDigits.length !== (documentType === "cpf" ? 11 : 14)) || createMutation.isPending}>
                      {createMutation.isPending ? "Gerando cobrança..." : `Assinar via Pix · ${brl(billingPlans[plan].cents / 100)}`}
                    </Button>
                  </CardContent>
                </Card>
              )}
            </section>
          )}

          {(subscription.asaas_subscription_id || subscription.asaas_payment_link_id) && access !== "paid" && access !== "courtesy" && (
            <Card>
              <CardHeader>
                <CardTitle>{billingEnabled ? "Assinatura em andamento" : "Assinatura em preparação"}</CardTitle>
                <CardDescription>{billingEnabled ? subscription.asaas_payment_link_id ? "Existe um checkout anterior vinculado. Solicite a conferência antes de iniciar outra contratação." : "Já existe uma solicitação vinculada a esta barbearia. Confira a fatura abaixo ou verifique o status antes de iniciar outra." : "A integração de pagamentos está em preparação. A consulta e a emissão de Pix estarão disponíveis quando a configuração for concluída."}</CardDescription>
              </CardHeader>
              {billingEnabled && pendingPayment && (
                <CardContent>
                  {subscription.asaas_payment_link_id || customerChoiceEnabled ? (
                    <div className="space-y-3">
                      <p className="text-sm text-muted-foreground">Valor: {brl(pendingPayment.value_cents / 100)} · Vencimento: {dateBR(pendingPayment.due_date, { day: "2-digit", month: "long", year: "numeric" })}</p>
                      {pendingPayment.invoice_url ? (
                        <a href={pendingPayment.invoice_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
                          <ExternalLink className="size-4" />Escolher forma de pagamento no Asaas
                        </a>
                      ) : (
                        <p className="text-sm text-muted-foreground">A fatura ainda está sendo disponibilizada pelo Asaas. Atualize o status em alguns instantes.</p>
                      )}
                    </div>
                  ) : (
                    <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
                      {pixQuery.data?.encodedImage ? <img src={`data:image/png;base64,${pixQuery.data.encodedImage}`} alt="QR Code Pix para pagamento" className="mx-auto aspect-square w-44 rounded-lg border bg-white p-2" /> : <div className="grid aspect-square w-44 place-items-center rounded-lg border bg-muted text-center text-xs text-muted-foreground">{pixQuery.isLoading ? "Carregando QR Code..." : "QR Code indisponível"}</div>}
                      <div className="min-w-0 space-y-3">
                        <p className="text-sm font-medium">Pagamento {pendingPayment.asaas_payment_id}</p>
                        <p className="text-sm text-muted-foreground">Valor: {brl(pendingPayment.value_cents / 100)} · Vencimento: {dateBR(pendingPayment.due_date, { day: "2-digit", month: "long", year: "numeric" })}</p>
                        <label htmlFor="pix-copy-paste" className="text-xs font-medium text-muted-foreground">Pix Copia e Cola</label>
                        <textarea id="pix-copy-paste" readOnly value={pixQuery.data?.payload ?? ""} className="min-h-24 w-full rounded-lg border border-input bg-muted/40 p-3 text-xs" />
                        <Button onClick={copyPix} disabled={!pixQuery.data?.payload}><Copy className="mr-2 size-4" />Copiar código Pix (Copia e Cola)</Button>
                        {pixQuery.error && <p role="alert" className="text-xs text-destructive">Não foi possível carregar o QR Code. Atualize o status ou tente novamente.</p>}
                      </div>
                    </div>
                  )}
                </CardContent>
              )}
            </Card>
          )}

          {access === "courtesy" && <Alert><Sparkles className="size-4" /><AlertTitle>Plano cortesia ativo</AlertTitle><AlertDescription>Esta barbearia está isenta de cobranças enquanto a cortesia estiver válida.</AlertDescription></Alert>}
          {access === "paid" && <Alert><CheckCircle2 className="size-4" /><AlertTitle>Assinatura ativa</AlertTitle><AlertDescription>Seu acesso está liberado. Obrigado por fazer parte do BarberCircuit.</AlertDescription></Alert>}

          <Card>
            <CardHeader><CardTitle>Histórico de faturas e pagamentos</CardTitle><CardDescription>Últimos pagamentos vinculados à assinatura desta barbearia.</CardDescription></CardHeader>
            <CardContent>
              {billing.payments.length === 0 ? <p className="py-5 text-center text-sm text-muted-foreground">Nenhuma fatura registrada até o momento.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-sm">
                    <thead className="border-b text-xs text-muted-foreground"><tr><th className="px-2 py-3 font-medium">Vencimento</th><th className="px-2 py-3 font-medium">Valor</th><th className="px-2 py-3 font-medium">Status</th><th className="px-2 py-3 text-right font-medium">Fatura</th></tr></thead>
                    <tbody className="divide-y">
                      {billing.payments.map((payment) => (
                        <tr key={payment.id}>
                          <td className="px-2 py-3">{dateBR(payment.due_date, { day: "2-digit", month: "short", year: "numeric" })}</td>
                          <td className="px-2 py-3 font-medium">{brl(payment.value_cents / 100)}</td>
                          <td className="px-2 py-3">{billingStatusLabels[payment.status] ?? payment.status}</td>
                          <td className="px-2 py-3 text-right">{payment.invoice_url ? <a href={payment.invoice_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Visualizar <ExternalLink className="size-3" /></a> : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
