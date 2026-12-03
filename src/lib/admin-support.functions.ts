import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/admin-middleware";
import { attachCatalogAuth } from "@/lib/attach-auth";
import type { Database } from "@/integrations/supabase/types";

function createPlatformAdminClient() {
  const supabaseUrl = process.env["SUPABASE_URL"];
  const secretKey = process.env["SUPABASE_SECRET_KEY"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];

  if (!supabaseUrl || !secretKey) {
    throw new Error("A chave secreta do Supabase ainda não foi configurada no servidor.");
  }

  return createClient<Database>(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

const ticketIdSchema = z.object({ ticketId: z.string().uuid() });
const listSchema = z.object({
  status: z.enum(["all", "open", "in_progress", "waiting_user", "resolved", "closed"]).default("all"),
});
const replySchema = z.object({
  ticketId: z.string().uuid(),
  body: z.string().trim().min(1).max(5000),
});
const adminAttachmentSchema = z.object({
  ticketId: z.string().uuid(),
  messageId: z.string().uuid(),
  objectPath: z.string().min(1).max(500),
  fileName: z.string().min(1).max(255),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  sizeBytes: z.number().int().positive().max(5 * 1024 * 1024),
});
const statusSchema = z.object({
  ticketId: z.string().uuid(),
  status: z.enum(["open", "in_progress", "waiting_user", "resolved", "closed"]),
});

export const getPlatformSupportTickets = createServerFn({ method: "POST" })
  .middleware([attachCatalogAuth, requirePlatformAdmin])
  .inputValidator((input: unknown) => listSchema.parse(input))
  .handler(async ({ data }) => {
    // Support tables are not yet included in generated Supabase types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminDb = createPlatformAdminClient() as any;
    let query = adminDb
      .from("support_tickets")
      .select("id, requester_user_id, requester_type, barbershop_id, subject, category, description, status, priority, created_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(200);
    if (data.status !== "all") query = query.eq("status", data.status);
    const { data: tickets, error } = await query;
    if (error) {
      console.error("[Platform support] Failed to list tickets:", error.code ?? "UNKNOWN");
      throw new Error("Não foi possível carregar os chamados.");
    }
    return tickets ?? [];
  });

export const getPlatformSupportMessages = createServerFn({ method: "POST" })
  .middleware([attachCatalogAuth, requirePlatformAdmin])
  .inputValidator((input: unknown) => ticketIdSchema.parse(input))
  .handler(async ({ data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminDb = createPlatformAdminClient() as any;
    const { data: messages, error } = await adminDb
      .from("support_messages")
      .select("id, ticket_id, sender_user_id, sender_type, body, created_at")
      .eq("ticket_id", data.ticketId)
      .order("created_at", { ascending: true })
      .limit(300);
    if (error) {
      console.error("[Platform support] Failed to load messages:", error.code ?? "UNKNOWN");
      throw new Error("Não foi possível carregar o histórico do chamado.");
    }
    return messages ?? [];
  });

export const replyToPlatformSupportTicket = createServerFn({ method: "POST" })
  .middleware([attachCatalogAuth, requirePlatformAdmin])
  .inputValidator((input: unknown) => replySchema.parse(input))
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminDb = createPlatformAdminClient() as any;
    const { data: message, error } = await adminDb
      .from("support_messages")
      .insert({
        ticket_id: data.ticketId,
        sender_user_id: context.adminUserId,
        sender_type: "support",
        body: data.body,
      })
      .select("id, ticket_id, sender_user_id, sender_type, body, created_at")
      .single();
    if (error || !message) {
      console.error("[Platform support] Failed to send reply:", error?.code ?? "UNKNOWN");
      throw new Error("Não foi possível enviar a resposta. Tente novamente.");
    }
    const { error: updateError } = await adminDb
      .from("support_tickets")
      .update({ status: "waiting_user", updated_at: new Date().toISOString() })
      .eq("id", data.ticketId);
    if (updateError) {
      console.error("[Platform support] Failed to update ticket after reply:", updateError.code ?? "UNKNOWN");
      throw new Error("A resposta foi enviada, mas não foi possível atualizar o status do chamado.");
    }
    return message;
  });

export const setPlatformSupportTicketStatus = createServerFn({ method: "POST" })
  .middleware([attachCatalogAuth, requirePlatformAdmin])
  .inputValidator((input: unknown) => statusSchema.parse(input))
  .handler(async ({ data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminDb = createPlatformAdminClient() as any;
    const { data: ticket, error } = await adminDb
      .from("support_tickets")
      .update({
        status: data.status,
        updated_at: new Date().toISOString(),
        closed_at: data.status === "closed" || data.status === "resolved" ? new Date().toISOString() : null,
      })
      .eq("id", data.ticketId)
      .select("id, status")
      .single();
    if (error || !ticket) {
      console.error("[Platform support] Failed to update ticket status:", error?.code ?? "UNKNOWN");
      throw new Error("Não foi possível atualizar o status do chamado.");
    }
    return ticket;
  });


export const getPlatformSupportAttachments = createServerFn({ method: "POST" })
  .middleware([attachCatalogAuth, requirePlatformAdmin])
  .inputValidator((input: unknown) => ticketIdSchema.parse(input))
  .handler(async ({ data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminDb = createPlatformAdminClient() as any;
    const { data: attachments, error } = await adminDb
      .from("support_attachments")
      .select("id, ticket_id, message_id, object_path, file_name, mime_type, size_bytes, created_at")
      .eq("ticket_id", data.ticketId)
      .order("created_at", { ascending: true });
    if (error) {
      console.error("[Platform support] Failed to load attachments:", error.code ?? "UNKNOWN");
      throw new Error("Não foi possível carregar as imagens do chamado.");
    }
    return Promise.all((attachments ?? []).map(async (attachment: {
      id: string; object_path: string;
    }) => {
      const { data: signed, error: signedError } = await adminDb.storage
        .from("support-attachments")
        .createSignedUrl(attachment.object_path, 300);
      if (signedError || !signed) {
        throw new Error("Não foi possível gerar acesso às imagens do chamado.");
      }
      return { ...attachment, signed_url: signed.signedUrl };
    }));
  });

export const createPlatformSupportAttachmentUpload = createServerFn({ method: "POST" })
  .middleware([attachCatalogAuth, requirePlatformAdmin])
  .inputValidator((input: unknown) => z.object({
    ticketId: z.string().uuid(),
    extension: z.enum(["jpg", "png", "webp"]),
  }).parse(input))
  .handler(async ({ data }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminDb = createPlatformAdminClient() as any;
    const objectPath = data.ticketId + "/" + crypto.randomUUID() + "." + data.extension;
    const { data: signed, error } = await adminDb.storage
      .from("support-attachments")
      .createSignedUploadUrl(objectPath);
    if (error || !signed) {
      console.error("[Platform support] Failed to create attachment upload URL:", error?.name ?? "UNKNOWN");
      throw new Error("Não foi possível preparar o envio da imagem.");
    }
    return { objectPath, token: signed.token };
  });

export const registerPlatformSupportAttachment = createServerFn({ method: "POST" })
  .middleware([attachCatalogAuth, requirePlatformAdmin])
  .inputValidator((input: unknown) => adminAttachmentSchema.parse(input))
  .handler(async ({ data, context }) => {
    if (!data.objectPath.startsWith(data.ticketId + "/")) {
      throw new Error("Anexo inválido para este chamado.");
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminDb = createPlatformAdminClient() as any;
    const { data: saved, error } = await adminDb
      .from("support_attachments")
      .insert({
        ticket_id: data.ticketId,
        message_id: data.messageId,
        uploaded_by: context.adminUserId,
        object_path: data.objectPath,
        file_name: data.fileName,
        mime_type: data.mimeType,
        size_bytes: data.sizeBytes,
      })
      .select("id, ticket_id, message_id, object_path, file_name, mime_type, size_bytes, created_at")
      .single();
    if (error || !saved) {
      console.error("[Platform support] Failed to register attachment:", error?.code ?? "UNKNOWN");
      throw new Error("A imagem foi enviada, mas não foi possível vinculá-la à resposta.");
    }
    return saved;
  });
