import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type SupportContext = {
  supabase: import("@supabase/supabase-js").SupabaseClient;
  userId: string;
};

async function getOwnedShopId({ supabase, userId }: SupportContext) {
  const { data, error } = await supabase
    .from("barbershops")
    .select("id")
    .eq("owner_user_id", userId)
    .maybeSingle();

  if (error || !data) {
    throw new Error("Não foi possível identificar sua barbearia.");
  }

  return data.id;
}

function handleSupportDatabaseError(error: { code?: string | null; message?: string }) {
  const code = error.code ?? "UNKNOWN";
  console.error("[Support] Database request failed:", code, error.message ?? "");

  if (code === "42P01" || code === "PGRST205" || code === "PGRST204") {
    throw new Error(
      "A Central de Suporte ainda aguarda ativação no banco de dados. Seus dados não foram alterados.",
    );
  }

  throw new Error(
    "Não foi possível concluir a operação de suporte. Verifique sua conexão e tente novamente.",
  );
}

const createTicketSchema = z.object({
  subject: z.string().trim().min(4).max(120),
  category: z.enum([
    "appointments",
    "account_access",
    "barbershop_profile",
    "team_and_services",
    "billing_questions",
    "technical_issue",
    "other",
  ]),
  description: z.string().trim().min(10).max(5000),
});

const ticketIdSchema = z.object({ ticketId: z.string().uuid() });
const replySchema = z.object({
  ticketId: z.string().uuid(),
  body: z.string().trim().min(1).max(5000),
});

export const getMySupportTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // The support tables are introduced by a migration not yet reflected in generated Supabase types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supportDb = context.supabase as any;
    const { data, error } = await supportDb
      .from("support_tickets")
      .select("id, subject, category, description, status, priority, created_at, updated_at")
      .eq("requester_user_id", context.userId)
      .order("updated_at", { ascending: false })
      .limit(100);

    if (error) handleSupportDatabaseError(error);
    return data ?? [];
  });

export const createMySupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createTicketSchema.parse(input))
  .handler(async ({ data, context }) => {
    const shopId = await getOwnedShopId(context);
    // The support tables are introduced by a migration not yet reflected in generated Supabase types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supportDb = context.supabase as any;
    const { data: ticket, error } = await supportDb
      .from("support_tickets")
      .insert({
        requester_user_id: context.userId,
        requester_type: "shop_owner",
        barbershop_id: shopId,
        subject: data.subject,
        category: data.category,
        description: data.description,
      })
      .select("id, subject, category, status, priority, created_at, updated_at")
      .single();

    if (error) handleSupportDatabaseError(error);
    if (!ticket) throw new Error("Não foi possível criar o chamado. Tente novamente.");
    return ticket;
  });

export const getMySupportMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ticketIdSchema.parse(input))
  .handler(async ({ data, context }) => {
    // The support tables are introduced by a migration not yet reflected in generated Supabase types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supportDb = context.supabase as any;
    const { data: messages, error } = await supportDb
      .from("support_messages")
      .select("id, ticket_id, sender_user_id, sender_type, body, created_at")
      .eq("ticket_id", data.ticketId)
      .order("created_at", { ascending: true })
      .limit(200);

    if (error) handleSupportDatabaseError(error);
    return messages ?? [];
  });

export const replyToMySupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => replySchema.parse(input))
  .handler(async ({ data, context }) => {
    // The support tables are introduced by a migration not yet reflected in generated Supabase types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supportDb = context.supabase as any;
    const { data: message, error } = await supportDb
      .from("support_messages")
      .insert({
        ticket_id: data.ticketId,
        sender_user_id: context.userId,
        sender_type: "requester",
        body: data.body,
      })
      .select("id, ticket_id, sender_user_id, sender_type, body, created_at")
      .single();

    if (error) handleSupportDatabaseError(error);
    if (!message) throw new Error("Não foi possível enviar a resposta. Tente novamente.");
    return message;
  });


const supportAttachmentSchema = z.object({
  ticketId: z.string().uuid(),
  messageId: z.string().uuid().optional(),
  attachments: z.array(z.object({
    objectPath: z.string().min(1).max(500),
    fileName: z.string().min(1).max(255),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    sizeBytes: z.number().int().positive().max(5 * 1024 * 1024),
  })).min(1).max(5),
});

export const registerMySupportAttachments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => supportAttachmentSchema.parse(input))
  .handler(async ({ data, context }) => {
    // The attachments table is introduced by a migration not yet reflected in generated Supabase types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supportDb = context.supabase as any;
    const rows = data.attachments.map((attachment) => {
      if (!attachment.objectPath.startsWith(`${data.ticketId}/`)) {
        throw new Error("Anexo inválido para este chamado.");
      }
      return {
        ticket_id: data.ticketId,
        message_id: data.messageId ?? null,
        uploaded_by: context.userId,
        object_path: attachment.objectPath,
        file_name: attachment.fileName,
        mime_type: attachment.mimeType,
        size_bytes: attachment.sizeBytes,
      };
    });
    const { data: saved, error } = await supportDb
      .from("support_attachments")
      .insert(rows)
      .select("id, ticket_id, message_id, object_path, file_name, mime_type, size_bytes, created_at");
    if (error) handleSupportDatabaseError(error);
    return saved ?? [];
  });

export const getMySupportAttachments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ticketIdSchema.parse(input))
  .handler(async ({ data, context }) => {
    // The attachments table is introduced by a migration not yet reflected in generated Supabase types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supportDb = context.supabase as any;
    const { data: attachments, error } = await supportDb
      .from("support_attachments")
      .select("id, ticket_id, message_id, object_path, file_name, mime_type, size_bytes, created_at")
      .eq("ticket_id", data.ticketId)
      .order("created_at", { ascending: true });
    if (error) handleSupportDatabaseError(error);
    return Promise.all((attachments ?? []).map(async (attachment: {
      id: string; object_path: string;
    }) => {
      const { data: signed, error: signedError } = await context.supabase.storage
        .from("support-attachments")
        .createSignedUrl(attachment.object_path, 300);
      if (signedError || !signed) {
        throw new Error("Não foi possível carregar as imagens do chamado.");
      }
      return { ...attachment, signed_url: signed.signedUrl };
    }));
  });
