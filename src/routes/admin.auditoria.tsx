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
  pending: "Pendente", under_review: "Em processamento", approved: "Aprovada",
  rejected: "Recusada", completed: "Concluída", cancelled: "Cancelada",
};

function isJsonObject(value: Json | null | undefined): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatCount(value: Json | undefined): string {
  return typeof value === "number" ? value.toLocaleString("pt-BR") : "—";
}

const STALE_EXECUTION_THRESHOLD_MS = 15 * 60 * 1000;

type StaleExecutionState = "stale" | "missing_timestamp" | null;

function getStaleExecutionState(
  report: Json | null | undefined,
  deletionStartedAt: string | null,
  now = Date.now(),
): StaleExecutionState {
  if (!isJsonObject(report) || report["execution_status"] !== "running") return null;

  const heartbeatAt = report["heartbeat_at"];
  const reportStartedAt = report["started_at"];
  const lastActivity = typeof heartbeatAt === "string"
    ? heartbeatAt
    : typeof reportStartedAt === "string" ? reportStartedAt : deletionStartedAt;
  if (!lastActivity) return "missing_timestamp";

  const timestamp = Date.parse(lastActivity);
  if (!Number.isFinite(timestamp)) return "missing_timestamp";
  return now - timestamp >= STALE_EXECUTION_THRESHOLD_MS ? "stale" : null;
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
  const suspectedInterruptedRows = rows.filter((row) =>
    getStaleExecutionState(row.deletion_report, row.deletion_started_at) !== null
  );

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
            <p className="mt-2 text-sm text-muted-foreground">Consulte comprovantes e resultados de exclusões de contas e barbearias.</p>
          </div>
          <button type="button" onClick={() => void audit.refetch()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted" disabled={audit.isFetching}>
            <RefreshCw className={`size-4 ${audit.isFetching ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </header>

        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Registros encontrados</p><p className="mt-2 text-2xl font-semibold">{(audit.data?.pagination.total ?? 0).toLocaleString("pt-BR")}</p></div>
          <div className="rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Página atual</p><p className="mt-2 text-2xl font-semibold">{page} <span className="text-sm font-normal text-muted-foreground">de {audit.data?.pagination.totalPages ?? 1}</span></p></div>
          <div className="rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Possíveis interrupções nesta página</p><p className="mt-2 text-2xl font-semibold">{suspectedInterruptedRows.length.toLocaleString("pt-BR")}</p></div>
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
              <option value="all">Todos os status</option><option value="completed">Concluídas</option><option value="pending">Pendentes</option><option value="under_review">Em processamento</option><option value="approved">Aprovadas</option><option value="rejected">Recusadas</option><option value="cancelled">Canceladas</option>
            </select>
            <button type="button" onClick={() => { setSearch(""); setTerm(""); setStatus("all"); setPage(1); }} className="h-10 rounded-xl border border-border px-3 text-sm hover:bg-muted">Limpar filtros</button>
          </div>
          {term && !/^[0-9a-f-]{36}$/i.test(term) && <p className="mt-2 text-xs text-destructive">Informe um UUID completo para pesquisar.</p>}
        </section>

        {suspectedInterruptedRows.length > 0 && (
          <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
            <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-amber-600" /> Atenção: execução possivelmente interrompida</div>
            <p className="mt-2 text-muted-foreground">Há {suspectedInterruptedRows.length} registro(s) nesta página sem atividade registrada há pelo menos 15 minutos ou sem horário confiável.</p>
            <p className="mt-2 text-muted-foreground">Isso é um alerta, não uma confirmação de falha. O horário representa a última etapa ou lote salvo, não uma conexão contínua com o processo. Não tente executar a exclusão novamente. Confira os logs e o estado real dos dados antes de qualquer decisão administrativa.</p>
          </div>
        )}
        {audit.isError && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{audit.error instanceof Error ? audit.error.message : "Erro ao carregar auditoria."}</div>}
        {audit.isPending ? <div className="rounded-xl border border-border p-8 text-center text-sm text-muted-foreground">Carregando registros...</div> : (
          <section className="overflow-hidden rounded-2xl border border-border bg-card">
            {rows.length === 0 ? <div className="p-10 text-center"><Clock3 className="mx-auto size-8 text-muted-foreground" /><p className="mt-3 font-medium">Nenhum registro encontrado</p><p className="mt-1 text-sm text-muted-foreground">Tente alterar o filtro ou a identificação pesquisada.</p></div> : (
              <div className="divide-y divide-border">
                {rows.map((row) => (
                  <article key={row.id} className="space-y-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-xs text-muted-foreground">Solicitação {row.id}</p>
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${row.status === "completed" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}>
                        {row.status === "completed" ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
                        {statusLabels[row.status] ?? row.status}
                      </span>
                    </div>
                    <div className="grid gap-3 text-sm sm:grid-cols-3">
                      <div><p className="text-xs text-muted-foreground">Solicitada em</p><p className="mt-1">{dateTime.format(new Date(row.requested_at))}</p></div>
                      <div><p className="text-xs text-muted-foreground">Concluída em</p><p className="mt-1">{row.completed_at ? dateTime.format(new Date(row.completed_at)) : "—"}</p></div>
                      <div><p className="text-xs text-muted-foreground">Barbearia</p><p className="mt-1 font-medium">{row.barbershop_name ?? "Nome não registrado"}</p>{row.barbershop_slug && <p className="mt-1 text-xs text-muted-foreground">/{row.barbershop_slug}</p>}</div>
                    </div>
                    {getStaleExecutionState(row.deletion_report, row.deletion_started_at) && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
                        <p className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-400"><AlertTriangle className="size-4" /> Revisão administrativa necessária</p>
                        <p className="mt-1 text-muted-foreground">{getStaleExecutionState(row.deletion_report, row.deletion_started_at) === "missing_timestamp" ? "A execução está marcada como em andamento, mas não possui um horário confiável de atividade." : "Não há atividade registrada há pelo menos 15 minutos."}</p>
                        <p className="mt-2 text-muted-foreground">Não reinicie nem reenvie a exclusão. Primeiro verifique os logs e confirme quais operações realmente foram concluídas. O registro de atividade ajuda a localizar a última etapa salva, mas não comprova sozinho que o processo foi encerrado.</p>
                      </div>
                    )}
                    {row.resolution_note && <div className="rounded-lg bg-muted/50 p-3"><p className="text-xs font-medium text-muted-foreground">Resultado registrado</p><p className="mt-1 text-sm">{row.resolution_note}</p></div>}
                    {isJsonObject(row.deletion_report) && (
                      <details className="rounded-xl border border-border p-3">
                        <summary className="cursor-pointer text-sm font-medium">Relatório detalhado da execução</summary>
                        <div className="mt-3 space-y-4">
                          <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                            <div><p className="text-xs text-muted-foreground">Situação da execução</p><p className="mt-1 font-medium">{row.deletion_report["execution_status"] === "completed" ? "Concluída" : row.deletion_report["execution_status"] === "paused" ? "Pausada para revisão" : row.deletion_report["execution_status"] === "running" ? "Em andamento" : "Sem execução registrada"}</p></div>
                            <div><p className="text-xs text-muted-foreground">Início da execução</p><p className="mt-1">{row.deletion_started_at ? dateTime.format(new Date(row.deletion_started_at)) : "—"}</p></div>
                            <div><p className="text-xs text-muted-foreground">Última atividade salva</p><p className="mt-1">{typeof row.deletion_report["heartbeat_at"] === "string" ? dateTime.format(new Date(row.deletion_report["heartbeat_at"] as string)) : "—"}</p></div>
                            <div><p className="text-xs text-muted-foreground">Término registrado</p><p className="mt-1">{typeof row.deletion_report["finished_at"] === "string" ? dateTime.format(new Date(row.deletion_report["finished_at"])) : "—"}</p></div>
                          </div>
                          {typeof row.deletion_report["current_step"] === "string" && <p className="text-xs text-muted-foreground">Última operação em andamento: <strong className="text-foreground">{row.deletion_report["current_step"].replaceAll("_", " ")}</strong></p>}
                          {row.deletion_report["failure_step"] && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"><p className="font-medium text-destructive">Execução interrompida</p><p className="mt-1">Etapa: {String(row.deletion_report["failure_step"])}</p><p className="mt-1 text-xs text-muted-foreground">Código: {String(row.deletion_report["failure_code"] ?? "não informado")}</p></div>}
                          {isJsonObject(row.deletion_report["steps"]) && <div><p className="text-xs font-semibold text-muted-foreground">Etapas concluídas</p><ul className="mt-2 grid gap-2 sm:grid-cols-2">{Object.entries(row.deletion_report["steps"]).map(([step, done]) => <li key={step} className="flex items-center gap-2 text-xs"><span className={done === true ? "text-emerald-600" : "text-muted-foreground"}>{done === true ? "✓" : "—"}</span><span>{step.replaceAll("_", " ")}</span></li>)}</ul></div>}
                          {isJsonObject(row.deletion_report["step_details"]) && <div><p className="text-xs font-semibold text-muted-foreground">Checkpoints de execução</p><ul className="mt-2 grid gap-2 sm:grid-cols-2">{Object.entries(row.deletion_report["step_details"]).map(([step, detail]) => { const checkpoint = isJsonObject(detail) ? detail["status"] : undefined; return <li key={step} className="flex items-center gap-2 text-xs"><span className={checkpoint === "completed" ? "text-emerald-600" : checkpoint === "started" ? "text-amber-600" : "text-muted-foreground"}>{checkpoint === "completed" ? "✓" : checkpoint === "started" ? "◷" : "—"}</span><span>{step.replaceAll("_", " ").replaceAll(":", " / ")}</span></li>; })}</ul></div>}
                          {isJsonObject(row.deletion_report["files"]) && <div><p className="text-xs font-semibold text-muted-foreground">Arquivos removidos</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{Object.entries(row.deletion_report["files"]).map(([bucket, info]) => <div key={bucket} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs"><span>{bucket}</span><strong>{isJsonObject(info) ? formatCount(info["removed_count"]) : "—"}</strong></div>)}</div></div>}
                          {isJsonObject(row.deletion_report["records"]) && <div><p className="text-xs font-semibold text-muted-foreground">Registros afetados</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{Object.entries(row.deletion_report["records"]).map(([table, info]) => <div key={table} className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2 text-xs"><span>{table.replaceAll("_", " ")}</span><strong>{isJsonObject(info) ? formatCount(info["affected_count"]) : "—"}</strong></div>)}</div></div>}
                        </div>
                      </details>
                    )}
                    <details className="text-xs">
                      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Ver identificadores técnicos</summary>
                      <p className="mt-2 break-all font-mono">Usuário: {row.requester_user_id}</p>
                      {row.reviewed_at && <p className="mt-1">Revisada em: {dateTime.format(new Date(row.reviewed_at))}</p>}
                    </details>
                  </article>
                ))}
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
