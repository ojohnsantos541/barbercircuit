import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hasRecentAuthentication } from "./auth-recency.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type DeletionReport = {
  schema_version: number;
  execution_status: "running" | "completed" | "failed";
  started_at: string;
  finished_at?: string;
  completed_steps: string[];
  failure_step?: string;
  failure_code?: string;
};

async function listFiles(admin: SupabaseClient, bucket: string, folder = "", depth = 0): Promise<string[]> {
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
    offset += 1000;
  }
  return result;
}

async function fetchAllRows<T>(
  queryPage: (from: number, to: number) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>,
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;
  let offset = 0;
  while (true) {
    const { data, error } = await queryPage(offset, offset + pageSize - 1);
    if (error) throw new Error(`Could not read deletion records: ${error.message}`);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

async function removeFiles(admin: SupabaseClient, bucket: string, paths: string[]): Promise<void> {
  for (let index = 0; index < paths.length; index += 100) {
    const batch = paths.slice(index, index + 100);
    if (!batch.length) continue;
    const { error } = await admin.storage.from(bucket).remove(batch);
    if (error) throw new Error(`Could not remove files from ${bucket}: ${error.message}`);
  }
}

export async function handleRequest(request: Request) {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token || token === authorization) return json({ error: "Authentication required.", code: "INVALID_SESSION" }, 401);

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
  if (authError || !authData.user) return json({ error: "Invalid session.", code: "INVALID_SESSION" }, 401);
  if (!hasRecentAuthentication(token, authData.user.id, Math.floor(Date.now() / 1000))) {
    return json({ error: "Sign in again before completing account deletion.", code: "RECENT_AUTH_REQUIRED" }, 401);
  }

  const userId = authData.user.id;
  const { data: deletionRequest, error: requestError } = await admin
    .from("account_deletion_requests")
    .select("id, barbershop_id, status, deletion_report")
    .eq("requester_user_id", userId)
    .in("status", ["pending", "under_review"])
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (requestError || !deletionRequest) return json({ error: "No open deletion request was found." }, 409);

  const previousReport = deletionRequest.deletion_report as { execution_status?: string } | null;
  if (["running", "failed", "paused", "completed"].includes(previousReport?.execution_status ?? "")) {
    return json({
      error: "This deletion already has an execution result and requires administrative review.",
      status: "under_review",
    }, 409);
  }

  const startedAt = new Date().toISOString();
  const { data: claimed, error: claimError } = await admin.rpc("claim_account_deletion_execution", {
    p_request_id: deletionRequest.id,
    p_requester_user_id: userId,
    p_started_at: startedAt,
  });
  if (claimError) {
    console.error("Could not claim account deletion execution:", claimError);
    return json({ error: "Could not safely start the deletion process." }, 500);
  }
  if (claimed !== true) {
    return json({
      error: "This deletion is already running, failed, or no longer eligible for execution.",
      status: "under_review",
    }, 409);
  }

  const report: DeletionReport = {
    schema_version: 1,
    execution_status: "running",
    started_at: startedAt,
    completed_steps: [],
  };
  let currentStep = "initialization";

  const saveReport = async (
    status: "under_review" | "completed" = "under_review",
    resolutionNote = status === "completed"
      ? "Account deleted; the report lists completed steps."
      : "Deletion execution is in progress.",
  ) => {
    const { error } = await admin.from("account_deletion_requests").update({
      status,
      deletion_started_at: startedAt,
      deletion_report: report,
      ...(status === "completed" ? {
        completed_at: report.finished_at,
        reviewed_at: report.finished_at,
      } : {}),
      resolution_note: resolutionNote,
    }).eq("id", deletionRequest.id);
    if (error) throw new Error("Could not persist deletion audit report.");
  };

  const runStep = async (name: string, action: () => Promise<void>) => {
    currentStep = name;
    await action();
    report.completed_steps.push(name);
    await saveReport();
  };

  const updateCount = async (
    table: string,
    values: Record<string, unknown>,
    // Dynamic table names require a common filter callback across generated Supabase relation types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    filters: (query: any) => any,
  ): Promise<number> => {
    const query = filters(admin.from(table).update(values, { count: "exact" }));
    const { count, error } = await query.select("id");
    if (error) throw new Error(`Could not update ${table}: ${error.message}`);
    return count ?? 0;
  };

  const deleteCount = async (
    table: string,
    // Dynamic table names require a common filter callback across generated Supabase relation types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    filters: (query: any) => any,
  ): Promise<number> => {
    const query = filters(admin.from(table).delete({ count: "exact" }));
    const { count, error } = await query.select("id");
    if (error) throw new Error(`Could not delete ${table}: ${error.message}`);
    return count ?? 0;
  };

  try {
    let allTicketIds: string[] = [];
    let attachmentPaths: string[] = [];

    await runStep("verify_barbershop", async () => {
      const { data, error } = await admin.from("barbershops")
        .select("id, owner_user_id").eq("id", deletionRequest.barbershop_id).maybeSingle();
      if (error) throw new Error(`Could not verify barbershop: ${error.message}`);
      if (!data || data.owner_user_id !== userId) {
        throw new Error("The requested barbershop was not found for this account.");
      }
    });

    await runStep("read_support_records", async () => {
      const userTickets = await fetchAllRows<{ id: string }>((from, to) =>
        admin.from("support_tickets").select("id").eq("requester_user_id", userId).range(from, to));
      const shopTickets = await fetchAllRows<{ id: string }>((from, to) =>
        admin.from("support_tickets").select("id").eq("barbershop_id", deletionRequest.barbershop_id).range(from, to));
      allTicketIds = [...new Set([...userTickets, ...shopTickets].map((ticket) => ticket.id))];

      const userAttachments = await fetchAllRows<{ object_path: string }>((from, to) =>
        admin.from("support_attachments").select("object_path").eq("uploaded_by", userId).range(from, to));
      const ticketAttachments = allTicketIds.length
        ? await fetchAllRows<{ object_path: string }>((from, to) =>
          admin.from("support_attachments").select("object_path").in("ticket_id", allTicketIds).range(from, to))
        : [];
      attachmentPaths = [...new Set([
        ...userAttachments.map((row) => row.object_path),
        ...ticketAttachments.map((row) => row.object_path),
      ].filter(Boolean))];
    });

    await runStep("remove_support_files", async () => {
      await removeFiles(admin, "support-attachments", attachmentPaths);
    });

    await runStep("remove_barbershop_files", async () => {
      for (const bucket of ["barber-photos", "service-photos", "barbershop-logos"]) {
        await removeFiles(admin, bucket, await listFiles(admin, bucket, deletionRequest.barbershop_id));
      }
    });

    await runStep("anonymize_shop_appointment_history", async () => {
      await updateCount("appointment_history", {
        actor_user_id: null, actor_name: "Usuário removido", old_values: null, new_values: null,
      }, (query) => query.eq("barbershop_id", deletionRequest.barbershop_id));
    });

    await runStep("anonymize_shop_status_history", async () => {
      await updateCount("barbershop_status_history", {
        actor_user_id: null, reason: null,
      }, (query) => query.eq("barbershop_id", deletionRequest.barbershop_id));
    });

    await runStep("anonymize_user_appointment_history", async () => {
      await updateCount("appointment_history", {
        actor_user_id: null, actor_name: "Usuário removido", old_values: null, new_values: null,
      }, (query) => query.eq("actor_user_id", userId));
    });

    await runStep("anonymize_user_status_history", async () => {
      await updateCount("barbershop_status_history", {
        actor_user_id: null, reason: null,
      }, (query) => query.eq("actor_user_id", userId));
    });

    if (allTicketIds.length) {
      await runStep("anonymize_ticket_messages", async () => {
        await updateCount("support_messages", {
          sender_user_id: null, body: "Conteúdo removido conforme solicitação de exclusão.",
        }, (query) => query.in("ticket_id", allTicketIds));
      });

      await runStep("anonymize_support_tickets", async () => {
        await updateCount("support_tickets", {
          requester_user_id: null,
          subject: "Solicitação de suporte encerrada",
          description: "Dados pessoais removidos conforme solicitação de exclusão.",
        }, (query) => query.in("id", allTicketIds));
      });

      await runStep("delete_ticket_attachment_rows", async () => {
        await deleteCount("support_attachments", (query) => query.in("ticket_id", allTicketIds));
      });
    }

    await runStep("anonymize_user_support_messages", async () => {
      await updateCount("support_messages", {
        sender_user_id: null, body: "Conteúdo removido conforme solicitação de exclusão.",
      }, (query) => query.eq("sender_user_id", userId));
    });

    await runStep("delete_user_attachment_rows", async () => {
      await deleteCount("support_attachments", (query) => query.eq("uploaded_by", userId));
    });

    await runStep("delete_barbershop", async () => {
      const { count, error } = await admin.from("barbershops")
        .delete({ count: "exact" }).eq("id", deletionRequest.barbershop_id).eq("owner_user_id", userId).select("id");
      if (error) throw new Error(`Could not delete barbershop data: ${error.message}`);
      if (count !== 1) throw new Error("The owned barbershop was not deleted; account deletion cannot continue.");
    });

    await runStep("delete_auth_user", async () => {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw new Error(`Could not delete authentication account: ${error.message}`);
    });

    currentStep = "complete_audit";
    report.execution_status = "completed";
    report.finished_at = new Date().toISOString();
    report.completed_steps.push("complete_audit");
    await saveReport("completed");
    return json({ success: true });
  } catch (error) {
    report.execution_status = "failed";
    report.failure_step = currentStep;
    report.failure_code = error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code).slice(0, 80)
      : "EXECUTION_STEP_FAILED";
    report.finished_at = new Date().toISOString();
    try {
      await saveReport("under_review", "Deletion stopped and requires manual review. Automatic retries are disabled.");
    } catch (auditError) {
      console.error("Could not persist deletion audit failure state:", auditError);
    }
    console.error("Account deletion failed at step:", currentStep, "code:", report.failure_code);
    return json({
      error: "Deletion stopped and requires administrative review. Automatic retries are disabled.",
      status: "under_review",
      failure_step: currentStep,
    }, 500);
  }
}
