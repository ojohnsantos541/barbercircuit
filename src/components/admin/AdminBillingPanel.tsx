import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, ChevronDown, ChevronUp, Gift, RefreshCw, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getAdminBilling, getAdminBillingMetrics, getAdminBillingPayments, setAdminCourtesy } from "@/lib/billing.functions";

export function AdminBillingPanel() {
  const [page, setPage] = useState(1);
  const [planFilter, setPlanFilter] = useState<"all" | "monthly" | "yearly">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const queryClient = useQueryClient();
  const getBilling = useServerFn(getAdminBilling);
  const getMetrics = useServerFn(getAdminBillingMetrics);
  const saveCourtesy = useServerFn(setAdminCourtesy);
  const getPayments = useServerFn(getAdminBillingPayments);
  const query = useQuery({
    queryKey: ["admin-billing", page],
    queryFn: () => getBilling({ data: { page } }),
  });
  const metricsQuery = useQuery({
    queryKey: ["admin-billing-metrics", planFilter],
    queryFn: () => getMetrics({ data: { plan: planFilter === "all" ? null : planFilter } }),
  });
  const paymentQuery = useQuery({ queryKey: ["admin-billing-payments", historyId, historyPage], queryFn: () => getPayments({ data: { subscriptionId: historyId!, page: historyPage } }), enabled: Boolean(historyId) });
  const mutation = useMutation({
    mutationFn: (input: { subscriptionId: string; enabled: boolean; until: string | null; reason: string }) =>
      saveCourtesy({ data: input }),
    onSuccess: async () => {
      toast.success("Cortesia atualizada.");
      setSelectedId(null);
      setUntil("");
      setReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin-billing"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível atualizar a cortesia."),
  });

  const rows = query.data?.rows ?? [];
  const selected = rows.find((row) => row.id === selectedId);
  const grant = () => {
    if (!selectedId || reason.trim().length < 3) return;
    const expiresAt = until ? new Date(`${until}T23:59:59-03:00`).toISOString() : null;
    mutation.mutate({ subscriptionId: selectedId, enabled: true, until: expiresAt, reason: reason.trim() });
  };
  const revoke = (subscriptionId: string) => mutation.mutate({
    subscriptionId, enabled: false, until: null, reason: "Cortesia removida pelo administrador",
  });

  return (
    <section className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Gift className="size-5 text-primary" />Planos e cortesias</CardTitle>
          <CardDescription>Conceda isenção temporária ou permanente. A cortesia válida impede novas cobranças e mantém o acesso operacional.</CardDescription>
        </CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3 px-6">
          <p className="text-sm font-medium text-muted-foreground">Visão geral</p>
          <div className="flex gap-2">
            <Button size="sm" variant={planFilter === "all" ? "default" : "outline"} onClick={() => setPlanFilter("all")}>Todos</Button>
            <Button size="sm" variant={planFilter === "monthly" ? "default" : "outline"} onClick={() => setPlanFilter("monthly")}>Mensal</Button>
            <Button size="sm" variant={planFilter === "yearly" ? "default" : "outline"} onClick={() => setPlanFilter("yearly")}>Anual</Button>
          </div>
        </div>
        <div className="grid gap-3 px-6 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border p-4">
            <p className="text-xs text-muted-foreground">Barbearias ativas</p>
            <p className="mt-1 text-2xl font-semibold">{metricsQuery.isPending ? "—" : metricsQuery.data?.active_shops ?? "—"}</p>
          </div>
          <div className="rounded-xl border p-4">
            <p className="text-xs text-muted-foreground">Total recebido</p>
            <p className="mt-1 text-2xl font-semibold">{metricsQuery.isPending ? "—" : (Number(metricsQuery.data?.revenue_cents ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
          </div>
          <div className="rounded-xl border p-4">
            <p className="text-xs text-muted-foreground">Assinaturas atrasadas</p>
            <p className="mt-1 text-2xl font-semibold">{metricsQuery.isPending ? "—" : metricsQuery.data?.overdue_subscriptions ?? "—"}</p>
          </div>
          <div className="rounded-xl border p-4">
            <p className="text-xs text-muted-foreground">Vencem em até 7 dias</p>
            <p className="mt-1 text-2xl font-semibold">{metricsQuery.isPending ? "—" : metricsQuery.data?.expiring_soon ?? "—"}</p>
          </div>
        </div>
        {metricsQuery.error && <Alert variant="destructive" className="mx-6"><AlertTitle>Falha ao carregar indicadores</AlertTitle><AlertDescription>Atualize a página ou tente novamente.</AlertDescription></Alert>}
        <CardContent>
          {query.isPending && <p className="py-6 text-center text-sm text-muted-foreground">Carregando assinaturas...</p>}
          {query.error && <Alert variant="destructive"><AlertTitle>Falha ao carregar assinaturas</AlertTitle><AlertDescription>{query.error instanceof Error ? query.error.message : "Tente novamente."}</AlertDescription></Alert>}
          {query.data?.ready === false && <Alert variant="destructive"><AlertTitle>Estrutura de cobrança indisponível</AlertTitle><AlertDescription>A migração de assinaturas ainda não está aplicada neste ambiente.</AlertDescription></Alert>}
          {query.data?.ready && rows.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma barbearia cadastrada.</p>}
          {rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b text-xs text-muted-foreground"><tr><th className="px-2 py-3 font-medium">Barbearia</th><th className="px-2 py-3 font-medium">Plano</th><th className="px-2 py-3 font-medium">Status</th><th className="px-2 py-3 font-medium">Cortesia</th><th className="px-2 py-3 text-right font-medium">Ações</th></tr></thead>
                <tbody className="divide-y">
                  {rows.map((row) => {
                    const courtesyActive = row.courtesy && (!row.courtesy_until || Date.parse(row.courtesy_until) > Date.now());
                    return (
                      <Fragment key={row.id}>
                      <tr>
                        <td className="px-2 py-3 font-medium">{row.shopName}</td>
                        <td className="px-2 py-3">{row.plan === "monthly" ? "Mensal" : row.plan === "yearly" ? "Anual" : "—"}</td>
                        <td className="px-2 py-3 capitalize">{row.status === "active" ? "Ativo" : row.status === "trial" ? "Trial" : row.status === "pending" ? "Pendente" : row.status === "cancelled" ? "Cancelado" : row.status === "disputed" ? "Em disputa" : row.status}</td>
                        <td className="px-2 py-3">{courtesyActive ? row.courtesy_until ? `Até ${new Date(row.courtesy_until).toLocaleDateString("pt-BR")}` : "Permanente" : row.courtesy ? "Expirada" : "Não"}</td>
                        <td className="px-2 py-3 text-right">
                          <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" onClick={() => { setHistoryId(historyId === row.id ? null : row.id); setHistoryPage(1); }}><span className="sr-only">Histórico de pagamentos</span>{historyId === row.id ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}<span className="ml-1 hidden sm:inline">Pagamentos</span></Button>
                          {courtesyActive
                            ? <Button size="sm" variant="outline" onClick={() => revoke(row.id)} disabled={mutation.isPending}><X className="mr-1 size-3.5" />Remover</Button>
                            : <Button size="sm" variant="outline" onClick={() => { setSelectedId(row.id); setUntil(""); setReason(""); }}><Gift className="mr-1 size-3.5" />Conceder</Button>}
                          </div>
                        </td>
                      </tr>
                      {historyId === row.id && (
                        <tr><td colSpan={5} className="bg-muted/30 px-3 py-4">
                          <div className="mb-3 flex items-center justify-between"><p className="font-semibold">Histórico de pagamentos · {row.shopName}</p><span className="text-xs text-muted-foreground">{paymentQuery.data?.total ?? 0} registros</span></div>
                          {paymentQuery.isPending && <p className="py-3 text-sm text-muted-foreground">Carregando pagamentos...</p>}
                          {paymentQuery.error && <p className="py-3 text-sm text-destructive">Não foi possível carregar o histórico.</p>}
                          {paymentQuery.data && paymentQuery.data.rows.length === 0 && <p className="py-3 text-sm text-muted-foreground">Nenhum pagamento registrado.</p>}
                          {paymentQuery.data && paymentQuery.data.rows.length > 0 && <div className="overflow-x-auto">
                            <table className="w-full min-w-[520px] text-left text-xs"><thead><tr className="border-b text-muted-foreground"><th className="py-2">Vencimento</th><th className="py-2">Valor</th><th className="py-2">Status</th><th className="py-2">Cobertura até</th><th className="py-2 text-right">Fatura</th></tr></thead>
                            <tbody className="divide-y">{paymentQuery.data.rows.map(payment => <tr key={payment.id}>
                              <td className="py-2">{new Date(payment.due_date + "T12:00:00").toLocaleDateString("pt-BR")}</td>
                              <td className="py-2">{(payment.value_cents / 100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</td>
                              <td className="py-2">{payment.status}</td><td className="py-2">{payment.coverage_until ? new Date(payment.coverage_until).toLocaleDateString("pt-BR") : "—"}</td>
                              <td className="py-2 text-right">{payment.invoice_url ? <a className="font-medium text-primary underline-offset-4 hover:underline" href={payment.invoice_url} target="_blank" rel="noopener noreferrer">Abrir</a> : "—"}</td>
                            </tr>)}</tbody></table>
                            {paymentQuery.data.total > 10 && <div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="outline" disabled={historyPage <= 1 || paymentQuery.isFetching} onClick={() => setHistoryPage(p => Math.max(1,p-1))}>Anterior</Button><Button size="sm" variant="outline" disabled={historyPage*10 >= paymentQuery.data.total || paymentQuery.isFetching} onClick={() => setHistoryPage(p => p+1)}>Próxima</Button></div>}
                          </div>}
                        </td></tr>
                      )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {selected && (
            <div className="mt-5 rounded-xl border border-primary/30 bg-primary/5 p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div><h3 className="font-semibold">Conceder cortesia</h3><p className="text-sm text-muted-foreground">{selected.shopName}</p></div>
                <Button size="icon" variant="ghost" aria-label="Fechar formulário" onClick={() => setSelectedId(null)}><X className="size-4" /></Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm"><span className="font-medium">Válida até (opcional)</span><Input type="date" value={until} min={new Date().toISOString().slice(0,10)} onChange={(event) => setUntil(event.target.value)} /><span className="block text-xs text-muted-foreground">Deixe em branco para cortesia permanente.</span></label>
                <label className="space-y-1 text-sm"><span className="font-medium">Justificativa obrigatória</span><Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} placeholder="Ex.: parceria comercial" /></label>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={grant} disabled={mutation.isPending || reason.trim().length < 3}><Check className="mr-2 size-4" />{mutation.isPending ? "Salvando..." : "Confirmar cortesia"}</Button>
                <Button variant="ghost" onClick={() => setSelectedId(null)} disabled={mutation.isPending}>Cancelar</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      {query.data?.ready && query.data.total > 20 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Página {page} · {query.data.total} assinaturas</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1 || query.isFetching} onClick={() => setPage((value) => Math.max(1, value - 1))}>Anterior</Button>
            <Button size="sm" variant="outline" disabled={page * 20 >= query.data.total || query.isFetching} onClick={() => setPage((value) => value + 1)}>Próxima</Button>
          </div>
        </div>
      )}
      <div className="flex justify-end"><Button size="sm" variant="ghost" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw className="mr-2 size-4" />Atualizar lista</Button></div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4" />Ações disponíveis somente ao administrador autenticado. Cada concessão exige justificativa.</p>
    </section>
  );
}
