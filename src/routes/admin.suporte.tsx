import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Headset, MessageSquare, Paperclip, Send, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  getPlatformSupportTickets,
  getPlatformSupportMessages,
  getPlatformSupportAttachments,
  replyToPlatformSupportTicket,
  createPlatformSupportAttachmentUpload,
  registerPlatformSupportAttachment,
  setPlatformSupportTicketStatus,
} from "@/lib/admin-support.functions";

export const Route = createFileRoute("/admin/suporte")({
  head: () => ({
    meta: [
      { title: "Central de suporte — BarberCircuit" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  ssr: false,
  component: PlatformSupportInbox,
});

type TicketStatus = "open" | "in_progress" | "waiting_user" | "resolved" | "closed";

type SupportTicket = {
  id: string;
  requester_user_id: string;
  requester_type: string;
  barbershop_id: string | null;
  subject: string;
  category: string;
  description: string;
  status: TicketStatus;
  priority: string;
  created_at: string;
  updated_at: string;
};

type SupportMessage = {
  id: string;
  ticket_id: string;
  sender_user_id: string;
  sender_type: string;
  body: string;
  created_at: string;
};

const statusLabels: Record<TicketStatus, string> = {
  open: "Novo",
  in_progress: "Em atendimento",
  waiting_user: "Aguardando usuário",
  resolved: "Resolvido",
  closed: "Encerrado",
};

const categoryLabels: Record<string, string> = {
  appointments: "Agendamentos",
  account_access: "Acesso à conta",
  barbershop_profile: "Perfil da barbearia",
  team_and_services: "Equipe e serviços",
  billing_questions: "Dúvidas de cobrança",
  technical_issue: "Problema técnico",
  other: "Outros",
};

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});


async function uploadAdminSupportImages(ticketId: string, messageId: string, files: File[]) {
  for (const file of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      throw new Error("Use imagens JPG, PNG ou WebP de até 5 MB.");
    }
  }
  for (const file of files) {
    const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    const upload = await createPlatformSupportAttachmentUpload({ data: { ticketId, extension } });
    const { error } = await supabase.storage.from("support-attachments").uploadToSignedUrl(upload.objectPath, upload.token, file, { contentType: file.type, upsert: false });
    if (error) throw new Error("Não foi possível enviar uma das imagens. Tente novamente.");
    await registerPlatformSupportAttachment({ data: { ticketId, messageId, objectPath: upload.objectPath, fileName: file.name, mimeType: file.type as "image/jpeg" | "image/png" | "image/webp", sizeBytes: file.size } });
  }
}

function PlatformSupportInbox() {
  const [statusFilter, setStatusFilter] = useState<"all" | TicketStatus>("all");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const queryClient = useQueryClient();

  const ticketsQuery = useQuery({
    queryKey: ["platform-support-tickets", statusFilter],
    queryFn: async () => (await getPlatformSupportTickets({ data: { status: statusFilter } })) as SupportTicket[],
    staleTime: 10_000,
  });

  const selectedTicket = ticketsQuery.data?.find((ticket) => ticket.id === selectedTicketId) ?? null;

  const attachmentsQuery = useQuery({
    queryKey: ["platform-support-attachments", selectedTicketId],
    queryFn: async () => (await getPlatformSupportAttachments({ data: { ticketId: selectedTicketId! } })) as Array<{ id: string; message_id: string | null; file_name: string; signed_url: string }>,
    enabled: Boolean(selectedTicketId),
  });

  const messagesQuery = useQuery({
    queryKey: ["platform-support-messages", selectedTicketId],
    queryFn: async () => (await getPlatformSupportMessages({ data: { ticketId: selectedTicketId! } })) as SupportMessage[],
    enabled: Boolean(selectedTicketId),
  });

  const refreshTickets = async () => {
    await queryClient.invalidateQueries({ queryKey: ["platform-support-tickets"] });
    if (selectedTicketId) {
      await queryClient.invalidateQueries({
        queryKey: ["platform-support-messages", selectedTicketId],
      });
    }
  };

  const replyMutation = useMutation({
    mutationFn: async () => {
      const message = await replyToPlatformSupportTicket({
        data: { ticketId: selectedTicketId!, body: reply.trim() || "Imagem anexada" },
      });
      await uploadAdminSupportImages(selectedTicketId!, message.id, replyFiles);
      return message;
    },
    onSuccess: async () => {
      setReply("");
      setReplyFiles([]);
      await refreshTickets();
      if (selectedTicketId) await queryClient.invalidateQueries({ queryKey: ["platform-support-attachments", selectedTicketId] });
    },
  });

  const statusMutation = useMutation({
    mutationFn: (status: TicketStatus) =>
      setPlatformSupportTicketStatus({ data: { ticketId: selectedTicketId!, status } }),
    onSuccess: refreshTickets,
  });

  return (
    <main className="min-h-dvh bg-background">
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <header className="flex flex-col gap-4 border-b border-border/70 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <a
              href="/admin"
              className="mb-3 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" /> Voltar ao painel admin
            </a>
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
                <Headset className="size-5" />
              </span>
              <div>
                <h1 className="font-display text-2xl font-semibold sm:text-3xl">Central de suporte</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Receba, acompanhe e responda aos chamados da plataforma.
                </p>
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-2 self-start rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-4 text-primary" /> Acesso administrativo protegido
          </span>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.4fr)]">
          <section className={`overflow-hidden rounded-2xl border border-border bg-card ${selectedTicketId ? "hidden lg:block" : "block"}`}>
            <div className="space-y-3 border-b border-border p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">Chamados recebidos</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{ticketsQuery.data?.length ?? 0} exibido(s)</p>
                </div>
                <button
                  type="button"
                  onClick={() => void ticketsQuery.refetch()}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Atualizar
                </button>
              </div>
              <label className="sr-only" htmlFor="support-status-filter">Filtrar chamados</label>
              <select
                id="support-status-filter"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
                className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="all">Todos os chamados</option>
                <option value="open">Novos</option>
                <option value="in_progress">Em atendimento</option>
                <option value="waiting_user">Aguardando usuário</option>
                <option value="resolved">Resolvidos</option>
                <option value="closed">Encerrados</option>
              </select>
            </div>

            {ticketsQuery.isPending ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Carregando chamados...</p>
            ) : ticketsQuery.error ? (
              <div role="alert" className="p-5 text-sm text-destructive">
                {ticketsQuery.error instanceof Error ? ticketsQuery.error.message : "Erro ao carregar chamados."}
                <button type="button" onClick={() => void ticketsQuery.refetch()} className="ml-2 underline">Tentar novamente</button>
              </div>
            ) : ticketsQuery.data?.length ? (
              <div className="max-h-[70dvh] divide-y divide-border overflow-y-auto">
                {ticketsQuery.data.map((ticket) => (
                  <button
                    type="button"
                    key={ticket.id}
                    onClick={() => {
                      setSelectedTicketId(ticket.id);
                      setReply("");
                      replyMutation.reset();
                      statusMutation.reset();
                    }}
                    className={`block w-full space-y-2 p-4 text-left transition-colors hover:bg-muted/50 ${selectedTicketId === ticket.id ? "bg-primary/5 ring-1 ring-inset ring-primary/30" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="line-clamp-2 text-sm font-semibold">{ticket.subject}</span>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-[10px] font-medium">
                        {statusLabels[ticket.status as TicketStatus] ?? ticket.status}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {ticket.requester_type === "shop_owner" ? "Proprietário" : "Cliente"}
                      {ticket.barbershop_id ? " · Barbearia vinculada" : " · Geral"}
                    </p>
                    <p className="text-xs font-medium text-muted-foreground">{categoryLabels[ticket.category] ?? ticket.category}</p>
                    <p className="text-xs text-muted-foreground">
                      {dateTimeFormatter.format(new Date(ticket.created_at))}
                    </p>
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center">
                <MessageSquare className="mx-auto size-8 text-muted-foreground/50" />
                <p className="mt-3 text-sm font-medium">Nenhum chamado encontrado</p>
                <p className="mt-1 text-xs text-muted-foreground">Novos chamados aparecerão aqui.</p>
              </div>
            )}
          </section>

          <section className={`min-h-[520px] overflow-hidden rounded-2xl border border-border bg-card ${selectedTicketId ? "block" : "hidden lg:block"}`}>
            {!selectedTicketId ? (
              <div className="grid min-h-[520px] place-items-center p-8 text-center">
                <div>
                  <MessageSquare className="mx-auto size-10 text-muted-foreground/40" />
                  <h2 className="mt-3 font-semibold">Selecione um chamado</h2>
                  <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                    Escolha um chamado na lista para consultar o histórico e responder.
                  </p>
                </div>
              </div>
            ) : selectedTicket ? (
              <>
                <header className="space-y-3 border-b border-border p-4 sm:p-5">
                  <button type="button" onClick={() => setSelectedTicketId(null)} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden">
                    <ArrowLeft className="size-4" /> Voltar aos chamados
                  </button>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-primary">Detalhes do chamado</p>
                      <h2 className="mt-1 break-words font-display text-xl font-semibold">{selectedTicket.subject}</h2>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {categoryLabels[selectedTicket.category] ?? selectedTicket.category}
                        {" · "}{selectedTicket.requester_type === "shop_owner" ? "Proprietário" : "Cliente"}
                      </p>
                    </div>
                    <label className="w-full shrink-0 sm:w-52">
                      <span className="sr-only">Status do chamado</span>
                      <select
                        value={selectedTicket.status}
                        disabled={statusMutation.isPending}
                        onChange={(event) => statusMutation.mutate(event.target.value as TicketStatus)}
                        className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                      >
                        {Object.entries(statusLabels).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="whitespace-pre-wrap rounded-xl bg-muted/40 p-3 text-sm">{selectedTicket.description}</p>
                  {attachmentsQuery.isPending ? (
                    <p className="text-xs text-muted-foreground">Carregando imagens...</p>
                  ) : attachmentsQuery.data?.filter((attachment) => !attachment.message_id).length ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {attachmentsQuery.data.filter((attachment) => !attachment.message_id).map((attachment) => (
                        <a key={attachment.id} href={attachment.signed_url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-border bg-muted/30">
                          <img src={attachment.signed_url} alt={attachment.file_name} className="aspect-square w-full object-cover" loading="lazy" />
                          <span className="block truncate px-2 py-1 text-xs text-muted-foreground">{attachment.file_name}</span>
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {statusMutation.error && (
                    <p role="alert" className="text-sm text-destructive">
                      {statusMutation.error instanceof Error ? statusMutation.error.message : "Não foi possível atualizar o status."}
                    </p>
                  )}
                </header>

                <div className="max-h-[48dvh] min-h-56 space-y-3 overflow-y-auto p-4 sm:p-5">
                  {messagesQuery.isPending ? (
                    <p className="text-sm text-muted-foreground">Carregando histórico...</p>
                  ) : messagesQuery.error ? (
                    <p role="alert" className="text-sm text-destructive">
                      {messagesQuery.error instanceof Error ? messagesQuery.error.message : "Não foi possível carregar as mensagens."}
                    </p>
                  ) : messagesQuery.data?.length ? (
                    messagesQuery.data.map((message) => (
                      <article
                        key={message.id}
                        className={`max-w-[92%] rounded-2xl border p-3 sm:max-w-[80%] ${message.sender_type === "support" ? "ml-auto border-primary/20 bg-primary/5" : "border-border bg-muted/40"}`}
                      >
                        <p className="mb-1 text-[11px] font-semibold text-muted-foreground">
                          {message.sender_type === "support" ? "Equipe BarberCircuit" : "Solicitante"}
                        </p>
                        <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>
                        {attachmentsQuery.data?.filter((attachment) => attachment.message_id === message.id).map((attachment) => (
                          <a key={attachment.id} href={attachment.signed_url} target="_blank" rel="noreferrer" className="mt-2 block overflow-hidden rounded-lg border border-border">
                            <img src={attachment.signed_url} alt={attachment.file_name} className="max-h-56 w-auto object-contain" loading="lazy" />
                            <span className="block truncate px-2 py-1 text-xs text-muted-foreground">{attachment.file_name}</span>
                          </a>
                        ))}
                        <time className="mt-2 block text-right text-[10px] text-muted-foreground">
                          {dateTimeFormatter.format(new Date(message.created_at))}
                        </time>
                      </article>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground">Nenhuma mensagem adicional neste chamado.</p>
                  )}
                </div>

                <form
                  className="space-y-3 border-t border-border p-4 sm:p-5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (reply.trim() && !replyMutation.isPending) replyMutation.mutate();
                  }}
                >
                  <label htmlFor="support-admin-reply" className="block text-sm font-medium">Responder ao solicitante</label>
                  <div>
                    <label htmlFor="support-admin-reply-attachments" className="mb-2 flex items-center gap-2 text-sm font-medium">
                      <Paperclip className="size-4" /> Anexar fotos (opcional)
                    </label>
                    <input
                      id="support-admin-reply-attachments"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={(event) => setReplyFiles(Array.from(event.target.files ?? []).slice(0, 5))}
                      className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-sm file:font-medium"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">Até 5 imagens, JPG, PNG ou WebP, máximo de 5 MB cada.</p>
                    {replyFiles.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                        {replyFiles.map((file) => <li key={file.name + file.lastModified}>{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</li>)}
                      </ul>
                    )}
                  </div>
                  <textarea
                    id="support-admin-reply"
                    value={reply}
                    onChange={(event) => setReply(event.target.value)}
                    maxLength={5000}
                    rows={4}
                    placeholder="Digite sua resposta..."
                    className="w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  {replyMutation.error && (
                    <p role="alert" className="text-sm text-destructive">
                      {replyMutation.error instanceof Error ? replyMutation.error.message : "Não foi possível enviar a resposta."}
                    </p>
                  )}
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-muted-foreground">{reply.length}/5000 caracteres</p>
                    <button
                      type="submit"
                      disabled={(!reply.trim() && !replyFiles.length) || replyFiles.length > 5 || replyFiles.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) || replyMutation.isPending || selectedTicket.status === "closed" || selectedTicket.status === "resolved"}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Send className="size-4" />
                      {replyMutation.isPending ? "Enviando..." : "Enviar resposta"}
                    </button>
                  </div>
                  {(selectedTicket.status === "closed" || selectedTicket.status === "resolved") && (
                    <p className="text-xs text-muted-foreground">Reabra o chamado para enviar uma nova resposta.</p>
                  )}
                  {replyMutation.isSuccess && (
                    <p role="status" className="text-sm text-emerald-600">Resposta enviada com sucesso.</p>
                  )}
                </form>
              </>
            ) : (
              <div className="p-8 text-center text-sm text-muted-foreground">Atualizando chamado selecionado...</div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
