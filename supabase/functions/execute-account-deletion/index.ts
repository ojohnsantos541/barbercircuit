import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function readAuthTime(token: string): number | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
    const claims = JSON.parse(decoded);
    return typeof claims.auth_time === "number" ? claims.auth_time : null;
  } catch {
    return null;
  }
}

async function listBucketFiles(
  admin: ReturnType<typeof createClient>,
  bucket: string,
  folder = "",
  depth = 0,
): Promise<string[]> {
  if (depth > 8) throw new Error("Storage folder nesting exceeded the safety limit.");

  const files: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await admin.storage.from(bucket).list(folder, {
      limit: 1000,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Could not list ${bucket}: ${error.message}`);
    if (!data?.length) break;

    for (const item of data) {
      const path = folder ? `${folder}/${item.name}` : item.name;
      if (item.id === null) {
        files.push(...await listBucketFiles(admin, bucket, path, depth + 1));
      } else {
        files.push(path);
      }
    }

    if (data.length < 1000) break;
    offset += data.length;
  }

  return files;
}

async function removeStoragePaths(
  admin: ReturnType<typeof createClient>,
  bucket: string,
  paths: string[],
) {
  for (let index = 0; index < paths.length; index += 100) {
    const batch = paths.slice(index, index + 100);
    if (!batch.length) continue;
    const { error } = await admin.storage.from(bucket).remove(batch);
    if (error) throw new Error(`Could not remove files from ${bucket}: ${error.message}`);
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token || token === authorization) return json({ error: "Authentication required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Server configuration is incomplete." }, 500);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userResult, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userResult.user) return json({ error: "Invalid session." }, 401);

  const authTime = readAuthTime(token);
  const now = Math.floor(Date.now() / 1000);
  if (!authTime || now - authTime > 10 * 60 || authTime > now + 60) {
    return json({
      error: "For security, sign in again before completing account deletion.",
      code: "RECENT_AUTH_REQUIRED",
    }, 401);
  }

  const userId = userResult.user.id;
  const { data: shop, error: shopError } = await admin
    .from("barbershops")
    .select("id, owner_user_id")
    .eq("owner_user_id", userId)
    .maybeSingle();

  if (shopError || !shop) return json({ error: "Owned barbershop not found." }, 404);

  const { data: deletionRequest, error: requestError } = await admin
    .from("account_deletion_requests")
    .select("id, status")
    .eq("requester_user_id", userId)
    .eq("barbershop_id", shop.id)
    .in("status", ["pending", "under_review"])
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (requestError || !deletionRequest) {
    return json({ error: "No open deletion request was found for this account." }, 409);
  }

  const { error: markError } = await admin
    .from("account_deletion_requests")
    .update({ status: "under_review", resolution_note: "Deletion execution started." })
    .eq("id", deletionRequest.id);
  if (markError) return json({ error: "Could not start the deletion request." }, 500);

  try {
    const { data: tickets, error: ticketsError } = await admin
      .from("support_tickets")
      .select("id")
      .eq("barbershop_id", shop.id);
    if (ticketsError) throw new Error(`Could not read support tickets: ${ticketsError.message}`);

    const ticketIds = (tickets ?? []).map((ticket) => ticket.id);
    let attachmentPaths: string[] = [];
    if (ticketIds.length) {
      const { data: attachments, error: attachmentsError } = await admin
        .from("support_attachments")
        .select("object_path")
        .in("ticket_id", ticketIds);
      if (attachmentsError) throw new Error(`Could not read support attachments: ${attachmentsError.message}`);
      attachmentPaths = (attachments ?? []).map((item) => item.object_path).filter(Boolean);
    }

    await removeStoragePaths(admin, "support-attachments", attachmentPaths);
    for (const bucket of ["barber-photos", "service-photos", "barbershop-logos"]) {
      const paths = await listBucketFiles(admin, bucket, shop.id);
      await removeStoragePaths(admin, bucket, paths);
    }

    const { error: historyError } = await admin
      .from("appointment_history")
      .update({
        actor_user_id: null,
        actor_name: "Usuário removido",
        old_values: null,
        new_values: null,
      })
      .eq("barbershop_id", shop.id);
    if (historyError) throw new Error(`Could not anonymize appointment history: ${historyError.message}`);

    if (ticketIds.length) {
      const { error: messagesError } = await admin
        .from("support_messages")
        .update({ sender_user_id: null, body: "Conteúdo removido conforme solicitação de exclusão." })
        .in("ticket_id", ticketIds);
      if (messagesError) throw new Error(`Could not anonymize support messages: ${messagesError.message}`);

      const { error: attachmentRowsError } = await admin
        .from("support_attachments")
        .delete()
        .in("ticket_id", ticketIds);
      if (attachmentRowsError) throw new Error(`Could not remove support attachment records: ${attachmentRowsError.message}`);

      const { error: ticketsUpdateError } = await admin
        .from("support_tickets")
        .update({
          requester_user_id: null,
          subject: "Solicitação de suporte encerrada",
          description: "Dados pessoais removidos conforme solicitação de exclusão.",
        })
        .in("id", ticketIds);
      if (ticketsUpdateError) throw new Error(`Could not anonymize support tickets: ${ticketsUpdateError.message}`);
    }

    const { error: shopDeleteError } = await admin
      .from("barbershops")
      .delete()
      .eq("id", shop.id)
      .eq("owner_user_id", userId);
    if (shopDeleteError) throw new Error(`Could not delete barbershop data: ${shopDeleteError.message}`);

    const { error: authDeleteError } = await admin.auth.admin.deleteUser(userId);
    if (authDeleteError) throw new Error(`Could not delete authentication account: ${authDeleteError.message}`);

    const { error: completeError } = await admin
      .from("account_deletion_requests")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        reviewed_at: new Date().toISOString(),
        resolution_note: "Barbershop data and authentication account deleted; retained audit/support records were anonymized.",
      })
      .eq("id", deletionRequest.id);
    if (completeError) {
      console.error("Deletion completed but request status update failed:", completeError);
      return json({ success: true, warning: "Deletion completed; audit status needs administrative reconciliation." });
    }

    return json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown deletion error";
    await admin
      .from("account_deletion_requests")
      .update({ status: "under_review", resolution_note: `Execution paused: ${message.slice(0, 400)}` })
      .eq("id", deletionRequest.id);
    console.error("Account deletion paused:", message);
    return json({
      error: "The deletion process stopped safely and requires review before it can continue.",
      status: "under_review",
    }, 500);
  }
});
