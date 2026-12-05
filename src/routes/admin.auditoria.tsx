import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, RefreshCw, Search, ShieldCheck, Clock3, CheckCircle2, AlertTriangle } from "lucide-react";
import { getPlatformDeletionAudit } from "@/lib/admin-deletion-audit.functions";
import type { Json } from "@/integrations/supabase/types";

export const Route = createFileRoute("/admin/auditoria")({
  head: () => ({ meta: [{ title: "Auditoria e exclusões — BarberCircuit" }, { name: "robots", content: "noindex,nofollow" }] }),
  ssr: false,
  component: DeletionAuditPage,
});

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const statusLabels: Record<string, string> = {
  pending: "Pendente", under_review: "Em processamento / revisão manual", approved: "Aprovada",
  rejected: "Recusada", completed: "Concluída", cancelled: "Cancelada",
};

const stepLabels: Record<string, string> = {
  initialization: "Preparação da exclusão",
  verify_barbershop: "Verificação da barbearia",
  read_support_records: "Leitura dos registros de suporte",
  remove_support_files: "Remoção dos arquivos de suporte",
  remove_barbershop_files: "Remoção dos arquivos da barbearia",
  anonymize_shop_appointment_history: "Anonimização do histórico de agendamentos da barbearia",
  anonymize_shop_status_history: "Anonimização do histórico de status da barbearia",
  anonymize_user_appointment_history: "Anonimização do histórico de agendamentos do usuário",
  anonymize_user_status_history: "Anonimização do histórico de status do usuário",
  anonymize_ticket_messages: "Anonimização das mensagens dos chamados",
  anonymize_support_tickets: "Anonimização dos chamados de suporte",
  delete_ticket_attachment_rows: "Remoção dos registros de anexos dos chamados",
  anonymize_user_support_messages: "Anonimização das mensagens de suporte do usuário",
  delete_user_attachment_rows: "Remoção dos registros de anexos do usuário",
  delete_barbershop: "Exclusão da barbearia",
  delete_auth_user: "Exclusão do usuário",
  complete_audit: "Finalização do registro de auditoria",
};

const resolutionLabels: Record<string, string> = {
  "Account deleted; the report lists completed steps.": "Conta excluída. O relatório apresenta as etapas concluídas.",
  "Deletion execution is in progress.": "A exclusão está em andamento.",
  "Deletion execution started; automatic retries are disabled.": "A execução da exclusão foi iniciada. Novas tentativas automáticas estão desativadas.",
};

function translateStep(step: string): string {
  return stepLabels[step] ?? step.replaceAll("_", " ");
}

function isJsonObject(value: Json | null | undefined): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function DeletionAuditPage() {
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<"all" | "completed" | "pending" | "under_review" | "approved" | "rejected" | "cancelled">("all");
  const [page, setPage] = useState(1);
  const audit = useQuery({
    queryKey: ["platform-deletion-audit", page, status, term],
    queryFn: () => getPlatformDeletionAudit({ data: { page, pageSize: 20, status, search: term } }),
    staleTime: 15_000,
  });
  const rows = audit.data?.rows ?? [];
  const failureCount = audit.data?.failureCount ?? 0;

  return (
    <main className="min-h-dvh bg-background px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <a href="/admin" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Voltar à administração
        </a>
        <header className="flex flex-col gap-3 border-b border-border/70 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <ShieldCheck className="size-3.5" /> Área exclusiva do administrador
            </div>
            <h1 className="text-3xl font-semibold">Auditoria e exclusões</h1>
            <p className="mt-2 text-sm text-muted-foreground">Consulte solicitações, etapas concluídas e resultados de exclusões.</p>
          </div>
          <button type="button" onClick={() => void audit.refetch()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted" disabled={audit.isFetching}>
            <RefreshCw className={`size-4 ${audit.isFetching ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </header>

        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Registros encontrados</p><p className="mt-2 text-2xl font-semibold">{(audit.data?.pagination.total ?? 0).toLocaleString("pt-BR")}</p></div>
          <div className="rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Página atual</p><p className="mt-2 text-2xl font-semibold">{page} <span className="text-sm font-normal text-muted-foreground">de {audit.data?.pagination.totalPages ?? 1}</span></p></div>
          <div className="rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Falhas que exigem revisão</p><p className="mt-2 text-2xl font-semibold">{failureCount.toLocaleString("pt-BR")}</p></div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px_auto]">
            <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); setPage(1); setTerm(search.trim()); }}>
              <label className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por ID UUID" aria-label="Buscar por identificador UUID" className="h-10 w-full rounded-xl border border-input bg-background pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              </label>
              <button className="rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground" type="submit">Buscar</button>
            </form>
            <select value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setPage(1); }} aria-label="Filtrar por status" className="h-10 rounded-xl border border-input bg-background px-3 text-sm">
              <option value="all">Todos os status</option><option value="completed">Concluídas</option><option value="pending">Pendentes</option><option value="under_review">Em revisão manual</option><option value="approved">Aprovadas</option><option value="rejected">Recusadas</option><option value="cancelled">Canceladas</option>
            </select>
            <button type="button" onClick={() => { setSearch(""); setTerm(""); setStatus("all"); setPage(1); }} className="h-10 rounded-xl border border-border px-3 text-sm hover:bg-muted">Limpar filtros</button>
          </div>
          {term && !/^[0-9a-f-]{36}$/i.test(term) && <p className="mt-2 text-xs text-destructive">Informe um UUID completo para pesquisar.</p>}
        </section>

        {failureCount > 0 && (
          <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
            <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-amber-600" /> Atenção: execução interrompida</div>
            <p className="mt-2 text-muted-foreground">Há {failureCount} solicitação(ões) com falha no histórico completo. A execução não será repetida automaticamente e exige revisão manual antes de qualquer nova ação.</p>
          </div>
        )}
        {audit.isError && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{audit.error instanceof Error ? audit.error.message : "Erro ao carregar auditoria."}</div>}
        {audit.isPending ? <div className="rounded-xl border border-border p-8 text-center text-sm text-muted-foreground">Carregando registros...</div> : (
          <section className="overflow-hidden rounded-2xl border border-border bg-card">
            {rows.length === 0 ? <div className="p-10 text-center"><Clock3 className="mx-auto size-8 text-muted-foreground" /><p className="mt-3 font-medium">Nenhum registro encontrado</p><p className="mt-1 text-sm text-muted-foreground">Tente alterar o filtro ou a identificação pesquisada.</p></div> : (
              <div className="divide-y divide-border">
                {rows.map((row) => {
                  const detailsPurged = isJsonObject(row.deletion_report) && row.deletion_report["details_purged"] === true;
                  const retentionHoldActive = Boolean(row.retention_hold_until && new Date(row.retention_hold_until).getTime() > Date.now());
                  return (
                  <article key={row.id} className="space-y-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-xs text-muted-foreground">Solicitação {row.id}</p>
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${row.status === "completed" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}>
                        {row.status === "completed" ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
                        {statusLabels[row.status] ?? row.status}
                      </span>
                    </div>
                    <div className="grid gap-3 text-sm sm:grid-cols-4">
                      <div><p className="text-xs text-muted-foreground">Solicitada em</p><p className="mt-1">{dateTime.format(new Date(row.requested_at))}</p></div>
                      <div><p className="text-xs text-muted-foreground">Concluída em</p><p className="mt-1">{row.completed_at ? dateTime.format(new Date(row.completed_at)) : "—"}</p></div>
                      <div><p className="text-xs text-muted-foreground">Barbearia</p><p className="mt-1 font-medium">{row.barbershop_name ?? (detailsPurged ? "Dados removidos" : "Nome não registrado")}</p>{row.barbershop_slug && <p className="mt-1 text-xs text-muted-foreground">/{row.barbershop_slug}</p>}</div>
                      <div><p className="text-xs text-muted-foreground">Retenção dos detalhes</p><p className="mt-1">{row.details_purged_at ? `Removidos em ${dateTime.format(new Date(row.details_purged_at))}` : row.details_expires_at ? `Até ${dateTime.format(new Date(row.details_expires_at))}` : "Sem prazo definido (solicitação não encerrada)"}</p></div>
                    </div>
                    {retentionHoldActive && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
                        <p className="font-medium">Retenção especial ativa</p>
                        <p className="mt-1 text-muted-foreground">Os detalhes deste registro estão protegidos e não serão removidos automaticamente antes de {dateTime.format(new Date(row.retention_hold_until!))}.</p>
                        {row.retention_hold_reason && <p className="mt-1 text-muted-foreground">Motivo registrado: {row.retention_hold_reason}</p>}
                      </div>
                    )}
                    {detailsPurged ? (
                      <div className="rounded-xl border border-border bg-muted/40 p-3 text-sm">
                        <p className="font-medium">Detalhes técnicos removidos pela política de retenção</p>
                        <p className="mt-1 text-muted-foreground">Após 6 meses, os identificadores e o relatório detalhado foram eliminados automaticamente. O comprovante mínimo da solicitação permanece disponível.</p>
                      </div>
                    ) : row.resolution_note && <div className="rounded-lg bg-muted/50 p-3"><p className="text-xs font-medium text-muted-foreground">Resultado registrado</p><p className="mt-1 text-sm">{resolutionLabels[row.resolution_note] ?? row.resolution_note}</p></div>}
                    {!detailsPurged && isJsonObject(row.deletion_report) && (
                      <details className="rounded-xl border border-border p-3">
                        <summary className="cursor-pointer text-sm font-medium">Relatório da execução</summary>
                        <div className="mt-3 space-y-4">
                          <div className="grid gap-3 text-sm sm:grid-cols-3">
                            <div><p className="text-xs text-muted-foreground">Resultado</p><p className="mt-1 font-medium">{row.deletion_report["execution_status"] === "completed" ? "Concluída" : row.deletion_report["execution_status"] === "failed" ? "Falha — revisão manual" : row.deletion_report["execution_status"] === "running" ? "Em andamento" : "Sem execução registrada"}</p></div>
                            <div><p className="text-xs text-muted-foreground">Início</p><p className="mt-1">{row.deletion_started_at ? dateTime.format(new Date(row.deletion_started_at)) : "—"}</p></div>
                            <div><p className="text-xs text-muted-foreground">Término</p><p className="mt-1">{typeof row.deletion_report["finished_at"] === "string" ? dateTime.format(new Date(row.deletion_report["finished_at"] as string)) : "—"}</p></div>
                          </div>
                          {typeof row.deletion_report["failure_step"] === "string" && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"><p className="font-medium text-destructive">Ponto da falha</p><p className="mt-1">{translateStep(String(row.deletion_report["failure_step"]))}</p><p className="mt-1 text-xs text-muted-foreground">Código: {String(row.deletion_report["failure_code"] ?? "não informado")}</p><p className="mt-2 text-xs text-muted-foreground">Não repita a execução. Confira o estado real dos dados antes de qualquer ação manual.</p></div>}
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground">Etapas concluídas</p>
                            {Array.isArray(row.deletion_report["completed_steps"]) && row.deletion_report["completed_steps"].length > 0
                              ? <ul className="mt-2 grid gap-2 sm:grid-cols-2">{row.deletion_report["completed_steps"].filter((step): step is string => typeof step === "string").map((step) => <li key={step} className="flex items-center gap-2 text-xs"><span className="text-emerald-600">✓</span><span>{translateStep(step)}</span></li>)}</ul>
                              : <p className="mt-2 text-xs text-muted-foreground">Nenhuma etapa concluída foi registrada.</p>}
                          </div>
                        </div>
                      </details>
                    )}
                    {!detailsPurged && <details className="text-xs">
                      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Ver identificadores técnicos</summary>
                      <p className="mt-2 break-all font-mono">Usuário: {row.requester_user_id ?? "Não registrado"}</p>
                      {row.reviewed_at && <p className="mt-1">Revisada em: {dateTime.format(new Date(row.reviewed_at))}</p>}
                    </details>}
                  </article>
                  );
                })}
              </div>
            )}
            <footer className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
              <span className="text-muted-foreground">Página {page} de {audit.data?.pagination.totalPages ?? 1}</span>
              <div className="flex gap-2">
                <button type="button" disabled={page <= 1 || audit.isFetching} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-lg border border-border px-3 py-2 disabled:opacity-40">Anterior</button>
                <button type="button" disabled={page >= (audit.data?.pagination.totalPages ?? 1) || audit.isFetching} onClick={() => setPage((value) => value + 1)} className="rounded-lg border border-border px-3 py-2 disabled:opacity-40">Próxima</button>
              </div>
            </footer>
          </section>
        )}
        <p className="text-xs text-muted-foreground">Esta tela é somente leitura: não altera nem exclui registros e não reinicia execuções. O acesso é validado no servidor e limitado ao administrador da plataforma.</p>
      </div>
    </main>
  );
}
