import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarDays,
  CircleHelp,
  Clock3,
  LifeBuoy,
  LoaderCircle,
  MessageCircle,
  Paperclip,
  Send,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { PageHeader, Panel } from "@/components/barber/ui";
import { SupportAttachmentImage } from "@/components/barber/SupportAttachmentImage";
import { supabase } from "@/integrations/supabase/client";
type SupportTicket = {
  id: string;
  subject: string;
  category: string;
  description: string;
  status: string;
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

type SupportAttachment = {
  id: string;
  ticket_id: string;
  message_id: string | null;
  object_path: string;
  file_name: string;
  mime_type: "image/jpeg" | "image/png" | "image/webp";
  size_bytes: number;
  created_at: string;
};

import {
  createMySupportTicket,
  getMySupportMessages,
  getMySupportTickets,
  replyToMySupportTicket,
  registerMySupportAttachments,
  getMySupportAttachments,
} from "@/lib/support.functions";

export const Route = createFileRoute("/_authenticated/painel/suporte")({
  head: () => ({
    meta: [
      { title: "Suporte — BarberCircuit" },
      { name: "description", content: "Central de suporte da sua barbearia." },
    ],
  }),
  component: SupportPage,
});

const topics = [
  { title: "Agendamentos", description: "Dúvidas, conflitos ou problemas na agenda.", icon: CalendarDays },
  { title: "Problemas técnicos", description: "Erros, lentidão ou recursos que não funcionam.", icon: Wrench },
  { title: "Conta e acesso", description: "Ajuda com login, cadastro e configurações.", icon: ShieldCheck },
  { title: "Dúvidas gerais", description: "Orientações sobre como usar o BarberCircuit.", icon: CircleHelp },
];

const categories = [
  { value: "appointments", label: "Agendamentos" },
  { value: "account_access", label: "Conta e acesso" },
  { value: "barbershop_profile", label: "Perfil da barbearia" },
  { value: "team_and_services", label: "Equipe e serviços" },
  { value: "billing_questions", label: "Dúvidas administrativas" },
  { value: "technical_issue", label: "Problema técnico" },
  { value: "other", label: "Outro assunto" },
] as const;

const statusLabels: Record<string, string> = {
  open: "Aberto",
  in_progress: "Em atendimento",
  waiting_user: "Aguardando você",
  resolved: "Resolvido",
  closed: "Encerrado",
};

const statusStyles: Record<string, string> = {
  open: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  in_progress: "bg-primary/10 text-primary",
  waiting_user: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  resolved: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  closed: "bg-muted text-muted-foreground",
};

const categoryLabels: Record<string, string> = {
  appointments: "Agendamentos",
  account_access: "Conta e acesso",
  barbershop_profile: "Perfil da barbearia",
  team_and_services: "Equipe e serviços",
  billing_questions: "Dúvidas administrativas",
  technical_issue: "Problema técnico",
  other: "Outro assunto",
};

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});


async function uploadSupportImages(ticketId: string, files: File[], messageId?: string) {
  if (!files.length) return;
  const uploaded: Array<{ objectPath: string; fileName: string; mimeType: "image/jpeg" | "image/png" | "image/webp"; sizeBytes: number }> = [];
  try {
    for (const file of files) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
        throw new Error("Use imagens JPG, PNG ou WebP de até 5 MB.");
      }
      const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
      const objectPath = `${ticketId}/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from("support-attachments").upload(objectPath, file, {
        contentType: file.type,
        upsert: false,
      });
      if (error) throw new Error("Não foi possível enviar uma das imagens. Tente novamente.");
      uploaded.push({ objectPath, fileName: file.name, mimeType: file.type as "image/jpeg" | "image/png" | "image/webp", sizeBytes: file.size });
    }
    await registerMySupportAttachments({ data: { ticketId, messageId, attachments: uploaded } });
  } catch (error) {
    if (uploaded.length) await supabase.storage.from("support-attachments").remove(uploaded.map((item) => item.objectPath));
    throw error;
  }
}

function SupportPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<(typeof categories)[number]["value"]>("appointments");
  const [description, setDescription] = useState("");
  const [reply, setReply] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [replyFiles, setReplyFiles] = useState<File[]>([]);

  const ticketsQuery = useQuery({
    queryKey: ["my-support-tickets"],
    queryFn: () => getMySupportTickets(),
    retry: false,
  });

  const tickets = ticketsQuery.data ?? [];
  const activeTicketId = selectedTicketId ?? tickets[0]?.id ?? null;
  const activeTicket = tickets.find((ticket: SupportTicket) => ticket.id === activeTicketId);
  const attachmentsQuery = useQuery<SupportAttachment[]>({
    queryKey: ["my-support-attachments", activeTicketId],
    queryFn: async () => {
      const attachments = await getMySupportAttachments({ data: { ticketId: activeTicketId! } });
      return attachments as SupportAttachment[];
    },
    enabled: Boolean(activeTicketId),
    retry: false,
  });

  const messagesQuery = useQuery({
    queryKey: ["my-support-messages", activeTicketId],
    queryFn: () => getMySupportMessages({ data: { ticketId: activeTicketId! } }),
    enabled: Boolean(activeTicketId),
    retry: false,
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const ticket = await createMySupportTicket({
        data: { subject, category, description },
      });
      await uploadSupportImages(ticket.id, selectedFiles);
      return ticket;
    },
    onSuccess: async (ticket) => {
      setSubject("");
      setDescription("");
      setSelectedFiles([]);
      setCategory("appointments");
      setShowForm(false);
      setSelectedTicketId(ticket.id);
      await queryClient.invalidateQueries({ queryKey: ["my-support-tickets"] });
    },
  });

  const replyMutation = useMutation({
    mutationFn: async () => {
      const message = await replyToMySupportTicket({
        data: { ticketId: activeTicketId!, body: reply.trim() || "Imagem anexada" },
      });
      await uploadSupportImages(activeTicketId!, replyFiles, message.id);
      return message;
    },
    onSuccess: async () => {
      setReply("");
      setReplyFiles([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my-support-messages", activeTicketId] }),
        queryClient.invalidateQueries({ queryKey: ["my-support-tickets"] }),
      ]);
    },
  });

  function submitTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subject.trim() || !description.trim() || selectedFiles.length > 5) return;
    createMutation.mutate();
  }

  function submitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!reply.trim() && !replyFiles.length) || !activeTicketId || replyFiles.length > 5) return;
    replyMutation.mutate();
  }

  const databaseUnavailable =
    ticketsQuery.error instanceof Error &&
    ticketsQuery.error.message.toLowerCase().includes("aguarda ativação");

  return (
    <div className="space-y-6">
      <PageHeader
        demo={false}
        title="Central de suporte"
        subtitle="Abra solicitações e acompanhe o atendimento da sua barbearia."
      />

      <section className="rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <LifeBuoy className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold">Seu suporte, em um só lugar</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Conte o que aconteceu. Nossa equipe poderá acompanhar sua solicitação e responder por aqui.
            </p>
            <span className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background px-3 py-1 text-xs font-medium text-primary">
              <Clock3 className="size-3.5" /> Histórico de atendimento
            </span>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3">
          <h2 className="font-display text-lg font-semibold">Como podemos ajudar?</h2>
          <p className="mt-1 text-sm text-muted-foreground">Escolha o assunto mais próximo da sua dúvida.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {topics.map(({ title, description: detail, icon: Icon }) => (
            <article key={title} className="panel flex items-start gap-3 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-foreground">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-semibold">{title}</h3>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {databaseUnavailable ? (
        <div role="status" className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <p className="text-muted-foreground">
            A Central está pronta no código, mas aguarda a ativação da estrutura no banco. Nenhum chamado foi criado.
          </p>
        </div>
      ) : ticketsQuery.error ? (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          Não foi possível carregar seus chamados. Atualize a página e tente novamente.
        </div>
      ) : null}

      <Panel title="Meus chamados">
        <div className="flex flex-col gap-3 border-b border-border/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">Acompanhe as solicitações e as respostas da equipe.</p>
          <button
            type="button"
            onClick={() => setShowForm((value) => !value)}
            disabled={databaseUnavailable || Boolean(ticketsQuery.error)}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MessageCircle className="size-4" />
            {showForm ? "Cancelar" : "Novo chamado"}
          </button>
        </div>

        {showForm && (
          <form onSubmit={submitTicket} className="my-5 space-y-4 rounded-xl border border-border bg-muted/20 p-4">
            <div>
              <label htmlFor="support-subject" className="mb-1.5 block text-sm font-medium">Assunto</label>
              <input
                id="support-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                minLength={4}
                maxLength={120}
                required
                placeholder="Resuma o que precisa"
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div>
              <label htmlFor="support-category" className="mb-1.5 block text-sm font-medium">Categoria</label>
              <select
                id="support-category"
                value={category}
                onChange={(event) => setCategory(event.target.value as typeof category)}
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="support-attachments" className="mb-1.5 flex items-center gap-2 text-sm font-medium"><Paperclip className="size-4" /> Fotos ou prints (opcional)</label>
              <input
                id="support-attachments"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(event) => setSelectedFiles(Array.from(event.target.files ?? []).slice(0, 5))}
                className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-sm file:font-medium"
              />
              <p className="mt-1 text-xs text-muted-foreground">Até 5 imagens, JPG, PNG ou WebP, máximo de 5 MB cada.</p>
              {selectedFiles.length > 0 && (
                <div className="mt-2 rounded-lg border border-border bg-background p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium">{selectedFiles.length} imagem(ns) selecionada(s)</span>
                    <button type="button" onClick={() => setSelectedFiles([])} className="text-xs font-medium text-destructive hover:underline">Remover todas</button>
                  </div>
                  <ul className="space-y-1 text-xs text-muted-foreground">{selectedFiles.map((file) => <li key={file.name + file.lastModified} className="truncate">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</li>)}</ul>
                </div>
              )}
            </div>
            <div>
              <label htmlFor="support-description" className="mb-1.5 block text-sm font-medium">Como podemos ajudar?</label>
              <textarea
                id="support-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                minLength={10}
                maxLength={5000}
                required
                rows={5}
                placeholder="Descreva o problema ou sua dúvida com o máximo de detalhes possível."
                className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            {createMutation.error && <p role="alert" className="text-sm text-destructive">{createMutation.error.message}</p>}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={createMutation.isPending || subject.trim().length < 4 || description.trim().length < 10 || selectedFiles.length > 5 || selectedFiles.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
              >
                {createMutation.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
                Enviar chamado
              </button>
            </div>
          </form>
        )}

        {ticketsQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> Carregando chamados...
          </div>
        ) : tickets.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-9 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-secondary text-muted-foreground">
              <MessageCircle className="size-5" aria-hidden="true" />
            </span>
            <h3 className="mt-3 text-sm font-semibold">Nenhum chamado por enquanto</h3>
            <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
              Quando precisar de ajuda, abra um chamado. O histórico ficará disponível nesta página.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 pt-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.2fr)]">
            <div className="space-y-2">
              {tickets.map((ticket: SupportTicket) => (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => setSelectedTicketId(ticket.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-all ${activeTicketId === ticket.id ? "border-primary/50 bg-primary/5 shadow-sm" : "border-border hover:border-primary/30 hover:bg-muted/40"}`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="line-clamp-2 text-sm font-semibold">{ticket.subject}</span>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${statusStyles[ticket.status] ?? "bg-secondary text-secondary-foreground"}`}>{statusLabels[ticket.status] ?? ticket.status}</span>
                  </span>
                  <span className="mt-2 block text-xs text-muted-foreground">{categoryLabels[ticket.category] ?? ticket.category} · {dateTime.format(new Date(ticket.created_at))}</span>
                  {activeTicketId === ticket.id && <span className="mt-2 inline-flex items-center rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary">Em visualização</span>}
                </button>
              ))}
            </div>

            <section className="min-w-0 rounded-xl border border-border">
              {activeTicket ? (
                <>
                  <header className="border-b border-border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">{activeTicket.subject}</h3>
                      <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium">{statusLabels[activeTicket.status] ?? activeTicket.status}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Aberto em {dateTime.format(new Date(activeTicket.created_at))}</p>
                  </header>
                  <div className="max-h-[420px] min-h-40 space-y-3 overflow-y-auto p-4">
                    <article className="mr-auto max-w-[92%] rounded-xl border border-border bg-muted/50 p-3 text-sm">
                      <p className="mb-1 text-[11px] font-semibold text-muted-foreground">Descrição inicial</p>
                      <p className="whitespace-pre-wrap leading-6">{activeTicket.description}</p>
                      <p className="mt-2 text-right text-[10px] text-muted-foreground">{dateTime.format(new Date(activeTicket.created_at))}</p>
                    </article>
                    {attachmentsQuery.data?.filter((attachment) => !attachment.message_id).length ? (
                      <div className="mr-auto grid max-w-full grid-cols-2 gap-2 sm:grid-cols-3">
                        {attachmentsQuery.data.filter((attachment) => !attachment.message_id).map((attachment) => (
                          <SupportAttachmentImage
                            key={attachment.id}
                            attachmentId={attachment.id}
                            fileName={attachment.file_name}
                            className="overflow-hidden rounded-xl border border-border bg-muted/30"
                            imageClassName="aspect-square w-full object-cover"
                          />
                        ))}
                      </div>
                    ) : null}
                    {messagesQuery.isPending ? (
                      <p className="text-sm text-muted-foreground">Carregando conversa...</p>
                    ) : messagesQuery.error ? (
                      <p role="alert" className="text-sm text-destructive">Não foi possível carregar as mensagens.</p>
                    ) : (messagesQuery.data ?? []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">Nenhuma mensagem nesta conversa.</p>
                    ) : (messagesQuery.data ?? []).map((message: SupportMessage) => (
                      <article key={message.id} className={`max-w-[92%] rounded-xl p-3 text-sm ${message.sender_type === "support" ? "mr-auto bg-muted" : "ml-auto bg-primary/10"}`}>
                        <p className="mb-1 text-[11px] font-semibold text-muted-foreground">{message.sender_type === "support" ? "Equipe BarberCircuit" : "Você"}</p>
                        <p className="whitespace-pre-wrap leading-6">{message.body}</p>
                        {attachmentsQuery.data?.filter((attachment) => attachment.message_id === message.id).map((attachment) => (
                          <SupportAttachmentImage
                            key={attachment.id}
                            attachmentId={attachment.id}
                            fileName={attachment.file_name}
                            className="mt-2 block overflow-hidden rounded-lg border border-border"
                            imageClassName="max-h-56 w-auto object-contain"
                          />
                        ))}
                        <p className="mt-2 text-right text-[10px] text-muted-foreground">{dateTime.format(new Date(message.created_at))}</p>
                      </article>
                    ))}
                  </div>
                  {activeTicket.status !== "resolved" && activeTicket.status !== "closed" ? (
                    <form onSubmit={submitReply} className="space-y-2 border-t border-border p-3">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        aria-label="Anexar fotos à resposta"
                        onChange={(event) => setReplyFiles(Array.from(event.target.files ?? []).slice(0, 5))}
                        className="block w-full text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-xs file:font-medium"
                      />
                      <div className="flex gap-2">
                      <input
                        value={reply}
                        onChange={(event) => setReply(event.target.value)}
                        maxLength={5000}
                        aria-label="Sua mensagem"
                        placeholder="Escreva uma resposta..."
                        className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <button type="submit" aria-label="Enviar resposta" disabled={replyMutation.isPending || (!reply.trim() && !replyFiles.length) || replyFiles.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)} className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50">
                        {replyMutation.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
                      </button>
                      </div>
                      {replyFiles.length > 0 && <p className="text-xs text-muted-foreground">{replyFiles.length} imagem(ns) selecionada(s), até 5 MB cada.</p>}
                    </form>
                  ) : (
                    <p className="border-t border-border p-3 text-xs text-muted-foreground">Este chamado foi encerrado e não aceita novas respostas.</p>
                  )}
                  {replyMutation.error && <p role="alert" className="px-4 pb-3 text-xs text-destructive">{replyMutation.error.message}</p>}
                </>
              ) : null}
            </section>
          </div>
        )}
      </Panel>
    </div>
  );
}
