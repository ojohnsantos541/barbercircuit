import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function readAuthTime(token: string): number | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const value = part.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(value.padEnd(Math.ceil(value.length / 4) * 4, "=")));
    return typeof claims.auth_time === "number" ? claims.auth_time : null;
  } catch {
    return null;
  }
}

async function listFiles(admin: ReturnType<typeof createClient>, bucket: string, folder = "", depth = 0): Promise<string[]> {
  if (depth > 8) throw new Error("Storage folder nesting exceeded the safety limit.");
  const result: string[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await admin.storage.from(bucket).list(folder, {
      limit: 1000, offset, sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Could not list ${bucket}: ${error.message}`);
    if (!data?.length) break;
    for (const item of data) {
      const path = folder ? `${folder}/${item.name}` : item.name;
      if (item.id === null) result.push(...await listFiles(admin, bucket, path, depth + 1));
      else result.push(path);
    }
    if (data.length < 1000) break;
    offset += data.length;
  }
  return result;
}

async function removeFiles(admin: ReturnType<typeof createClient>, bucket: string, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    if (!batch.length) continue;
    const { error } = await admin.storage.from(bucket).remove(batch);
    if (error) throw new Error(`Could not remove files from ${bucket}: ${error.message}`);
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\\s+/i, "");
  if (!token || token === authorization) return json({ error: "Authentication required." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Server configuration is incomplete." }, 500);

  const userClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Invalid session." }, 401);
  const authTime = readAuthTime(token);
  const now = Math.floor(Date.now() / 1000);
  if (!authTime || now - authTime > 600 || authTime > now + 60) {
    return json({ error: "Sign in again before completing account deletion.", code: "RECENT_AUTH_REQUIRED" }, 401);
  }

  const userId = authData.user.id;
  const { data: deletionRequest, error: requestError } = await admin
    .from("account_deletion_requests")
    .select("id, barbershop_id, status")
    .eq("requester_user_id", userId)
    .in("status", ["pending", "under_review"])
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (requestError || !deletionRequest) return json({ error: "No open deletion request was found." }, 409);

  const { error: markError } = await admin.from("account_deletion_requests")
    .update({ status: "under_review", resolution_note: "Deletion execution started." })
    .eq("id", deletionRequest.id);
  if (markError) return json({ error: "Could not start the deletion request." }, 500);

  try {
    const { data: shop, error: shopError } = await admin.from("barbershops")
      .select("id, owner_user_id").eq("id", deletionRequest.barbershop_id).maybeSingle();
    if (shopError) throw new Error(`Could not verify barbershop: ${shopError.message}`);
    if (shop && shop.owner_user_id !== userId) throw new Error("Deletion request does not match the shop owner.");

    const { data: userTickets, error: userTicketsError } = await admin.from("support_tickets")
      .select("id").eq("requester_user_id", userId);
    if (userTicketsError) throw new Error(`Could not read user support tickets: ${userTicketsError.message}`);
    const userTicketIds = (userTickets ?? []).map((ticket) => ticket.id);

    const { data: shopTickets, error: shopTicketsError } = shop
      ? await admin.from("support_tickets").select("id").eq("barbershop_id", shop.id)
      : { data: [], error: null };
    if (shopTicketsError) throw new Error(`Could not read shop support tickets: ${shopTicketsError.message}`);
    const shopTicketIds = (shopTickets ?? []).map((ticket) => ticket.id);
    const allTicketIds = [...new Set([...userTicketIds, ...shopTicketIds])];

    const { data: userAttachments, error: userAttachmentsError } = await admin.from("support_attachments")
      .select("object_path").eq("uploaded_by", userId);
    if (userAttachmentsError) throw new Error(`Could not read uploaded attachments: ${userAttachmentsError.message}`);
    const { data: ticketAttachments, error: ticketAttachmentsError } = allTicketIds.length
      ? await admin.from("support_attachments").select("object_path").in("ticket_id", allTicketIds)
      : { data: [], error: null };
    if (ticketAttachmentsError) throw new Error(`Could not read ticket attachments: ${ticketAttachmentsError.message}`);

    const attachmentPaths = [...new Set([
      ...(userAttachments ?? []).map((row) => row.object_path),
      ...(ticketAttachments ?? []).map((row) => row.object_path),
    ].filter(Boolean))];
    await removeFiles(admin, "support-attachments", attachmentPaths);

    if (shop) {
      for (const bucket of ["barber-photos", "service-photos", "barbershop-logos"]) {
        await removeFiles(admin, bucket, await listFiles(admin, bucket, shop.id));
      }

      const { error: shopHistoryError } = await admin.from("appointment_history").update({
        actor_user_id: null, actor_name: "Usuário removido", old_values: null, new_values: null,
      }).eq("barbershop_id", shop.id);
      if (shopHistoryError) throw new Error(`Could not anonymize shop appointment history: ${shopHistoryError.message}`);

      const { error: statusHistoryError } = await admin.from("barbershop_status_history").update({
        actor_user_id: null, reason: null,
      }).eq("barbershop_id", shop.id);
      if (statusHistoryError) throw new Error(`Could not anonymize administrative history: ${statusHistoryError.message}`);
    }

    const { error: actorHistoryError } = await admin.from("appointment_history").update({
      actor_user_id: null, actor_name: "Usuário removido",
    }).eq("actor_user_id", userId);
    if (actorHistoryError) throw new Error(`Could not anonymize user audit references: ${actorHistoryError.message}`);

    const { error: actorStatusHistoryError } = await admin.from("barbershop_status_history").update({
      actor_user_id: null, reason: null,
    }).eq("actor_user_id", userId);
    if (actorStatusHistoryError) throw new Error(`Could not anonymize user status history: ${actorStatusHistoryError.message}`);

    if (allTicketIds.length) {
      const { error: messagesError } = await admin.from("support_messages").update({
        sender_user_id: null, body: "Conteúdo removido conforme solicitação de exclusão.",
      }).in("ticket_id", allTicketIds);
      if (messagesError) throw new Error(`Could not anonymize support messages: ${messagesError.message}`);

      const { error: ticketsUpdateError } = await admin.from("support_tickets").update({
        requester_user_id: null,
        subject: "Solicitação de suporte encerrada",
        description: "Dados pessoais removidos conforme solicitação de exclusão.",
      }).in("id", allTicketIds);
      if (ticketsUpdateError) throw new Error(`Could not anonymize support tickets: ${ticketsUpdateError.message}`);

      const { error: attachmentRowsError } = await admin.from("support_attachments")
        .delete().in("ticket_id", allTicketIds);
      if (attachmentRowsError) throw new Error(`Could not remove support attachment records: ${attachmentRowsError.message}`);
    }

    const { error: senderError } = await admin.from("support_messages").update({
      sender_user_id: null, body: "Conteúdo removido conforme solicitação de exclusão.",
    }).eq("sender_user_id", userId);
    if (senderError) throw new Error(`Could not anonymize user support messages: ${senderError.message}`);

    const { error: userAttachmentDeleteError } = await admin.from("support_attachments")
      .delete().eq("uploaded_by", userId);
    if (userAttachmentDeleteError) throw new Error(`Could not remove user attachment records: ${userAttachmentDeleteError.message}`);

    if (shop) {
      const { error: shopDeleteError } = await admin.from("barbershops")
        .delete().eq("id", shop.id).eq("owner_user_id", userId);
      if (shopDeleteError) throw new Error(`Could not delete barbershop data: ${shopDeleteError.message}`);
    }

    const { error: authDeleteError } = await admin.auth.admin.deleteUser(userId);
    if (authDeleteError) throw new Error(`Could not delete authentication account: ${authDeleteError.message}`);

    const { error: completeError } = await admin.from("account_deletion_requests").update({
      status: "completed",
      completed_at: new Date().toISOString(),
      reviewed_at: new Date().toISOString(),
      resolution_note: "Account deleted; retained appointment and support audit records were anonymized.",
    }).eq("id", deletionRequest.id);
    if (completeError) {
      console.error("Deletion completed but request status update failed:", completeError);
      return json({ success: true, warning: "Deletion completed; audit status needs administrative reconciliation." });
    }
    return json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown deletion error";
    await admin.from("account_deletion_requests").update({
      status: "under_review", resolution_note: `Execution paused: ${message.slice(0, 400)}`,
    }).eq("id", deletionRequest.id);
    console.error("Account deletion paused:", message);
    return json({ error: "Deletion stopped safely and requires review before it can continue.", status: "under_review" }, 500);
  }
});
