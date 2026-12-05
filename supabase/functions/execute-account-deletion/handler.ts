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
  execution_status: "running" | "completed" | "paused";
  started_at: string;
  finished_at?: string;
  failure_step?: string;
  failure_code?: string;
  steps: Record<string, boolean>;
  step_details: Record<string, {
    status: "started" | "completed";
    started_at: string;
    completed_at?: string;
    planned_count?: number;
    removed_count?: number;
  }>;
  heartbeat_at: string;
  current_step?: string;
  files: Record<string, { removed_count: number }>;
  records: Record<string, { affected_count: number }>;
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
    offset += data.length;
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

async function removeFiles(
  admin: SupabaseClient,
  bucket: string,
  paths: string[],
  onBatch?: (index: number, phase: "started" | "completed", count: number) => Promise<void>,
): Promise<number> {
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    if (!batch.length) continue;
    const batchIndex = Math.floor(i / 100);
    await onBatch?.(batchIndex, "started", batch.length);
    const { data, error } = await admin.storage.from(bucket).remove(batch);
    if (error) throw new Error(`Could not remove files from ${bucket}: ${error.message}`);
    const removedInBatch = data?.length ?? 0;
    removed += removedInBatch;
    await onBatch?.(batchIndex, "completed", removedInBatch);
  }
  return removed;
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
  const now = Math.floor(Date.now() / 1000);
  if (!hasRecentAuthentication(token, authData.user.id, now)) {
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
  if (previousReport?.execution_status === "paused" || previousReport?.execution_status === "running") {
    return json({
      error: "This deletion has a previous or active execution and requires administrative review.",
      status: "under_review",
    }, 409);
  }

  const startedAt = new Date().toISOString();
  const report: DeletionReport = {
    schema_version: 1,
    execution_status: "running",
    started_at: startedAt,
    steps: {},
    step_details: {},
    heartbeat_at: startedAt,
    files: {},
    records: {},
  };
  let currentStep = "initialization";

  const saveReport = async (status: "under_review" | "completed" = "under_review") => {
    report.heartbeat_at = new Date().toISOString();
    const { error } = await admin.from("account_deletion_requests").update({
      status,
      deletion_started_at: startedAt,
      deletion_report: report,
      ...(status === "completed" ? {
        completed_at: new Date().toISOString(),
        reviewed_at: new Date().toISOString(),
        resolution_note: "Account deleted; audit report records completed operations.",
      } : { resolution_note: "Deletion execution is being recorded for administrative audit." }),
    }).eq("id", deletionRequest.id);
    if (error) throw new Error("Could not persist deletion audit progress.");
  };

  const beginStep = async (step: string) => {
    currentStep = step;
    report.current_step = step;
    const previous = report.step_details[step];
    report.step_details[step] = {
      status: "started",
      started_at: previous?.started_at ?? new Date().toISOString(),
    };
    await saveReport();
  };

  const markStep = async (step: string) => {
    const now = new Date().toISOString();
    const checkpointAliases: Record<string, string> = {
      barbershop_verified: "verify_barbershop",
      support_records_read: "read_support_records",
      support_files_removed: "remove_support_files",
      barbershop_files_removed: "remove_barbershop_files",
      shop_appointment_history_anonymized: "anonymize_shop_appointment_history",
      shop_status_history_anonymized: "anonymize_shop_status_history",
      user_appointment_history_anonymized: "anonymize_user_appointment_history",
      user_status_history_anonymized: "anonymize_user_status_history",
      ticket_messages_anonymized: "anonymize_ticket_messages",
      support_tickets_anonymized: "anonymize_support_tickets",
      ticket_attachment_rows_deleted: "delete_ticket_attachment_rows",
      user_support_messages_anonymized: "anonymize_user_support_messages",
      user_attachment_rows_deleted: "delete_user_attachment_rows",
      barbershop_deleted: "delete_barbershop",
      auth_user_deleted: "delete_auth_user",
    };
    const checkpointKey = checkpointAliases[step] ?? step;
    const previous = report.step_details[checkpointKey];
    report.steps[step] = true;
    report.step_details[checkpointKey] = {
      ...previous,
      status: "completed",
      started_at: previous?.started_at ?? now,
      completed_at: now,
    };
    delete report.current_step;
    currentStep = checkpointKey;
    await saveReport();
  };

  const checkpointStorageBatch = async (
    bucket: string,
    index: number,
    phase: "started" | "completed",
    count: number,
  ) => {
    const key = `storage:${bucket}:batch:${index + 1}`;
    const now = new Date().toISOString();
    const previous = report.step_details[key];
    report.step_details[key] = phase === "started"
      ? { status: "started", started_at: previous?.started_at ?? now, planned_count: count }
      : {
        status: "completed",
        started_at: previous?.started_at ?? now,
        completed_at: now,
        planned_count: previous?.planned_count ?? count,
        removed_count: count,
      };
    if (phase === "completed") {
      report.files[bucket] ??= { removed_count: 0 };
      report.files[bucket].removed_count += count;
    }
    currentStep = key;
    report.current_step = key;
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
      error: "This deletion is already running, paused, or no longer eligible for execution.",
      status: "under_review",
    }, 409);
  }

  try {
    currentStep = "initialization";
    currentStep = "verify_barbershop";
    await beginStep("verify_barbershop");
    const { data: shop, error: shopError } = await admin.from("barbershops")
      .select("id, owner_user_id").eq("id", deletionRequest.barbershop_id).maybeSingle();
    if (shopError) throw new Error(`Could not verify barbershop: ${shopError.message}`);
    if (shop && shop.owner_user_id !== userId) throw new Error("Deletion request does not match the shop owner.");
    await markStep("barbershop_verified");

    currentStep = "read_support_records";
    await beginStep("read_support_records");
    const userTickets = await fetchAllRows<{ id: string }>((from, to) =>
      admin.from("support_tickets").select("id")
        .eq("requester_user_id", userId).range(from, to));
    const userTicketIds = userTickets.map((ticket) => ticket.id);

    const shopTickets = shop
      ? await fetchAllRows<{ id: string }>((from, to) =>
        admin.from("support_tickets").select("id")
          .eq("barbershop_id", shop.id).range(from, to))
      : [];
    const shopTicketIds = shopTickets.map((ticket) => ticket.id);
    const allTicketIds = [...new Set([...userTicketIds, ...shopTicketIds])];

    const userAttachments = await fetchAllRows<{ object_path: string }>((from, to) =>
      admin.from("support_attachments").select("object_path")
        .eq("uploaded_by", userId).range(from, to));
    const ticketAttachments = allTicketIds.length
      ? await fetchAllRows<{ object_path: string }>((from, to) =>
        admin.from("support_attachments").select("object_path")
          .in("ticket_id", allTicketIds).range(from, to))
      : [];

    const attachmentPaths = [...new Set([
      ...userAttachments.map((row) => row.object_path),
      ...ticketAttachments.map((row) => row.object_path),
    ].filter(Boolean))];
    await markStep("support_records_read");

    currentStep = "remove_support_files";
    await beginStep("remove_support_files");
    report.files["support-attachments"] = { removed_count: 0 };
    await removeFiles(admin, "support-attachments", attachmentPaths,
      (index, phase, count) => checkpointStorageBatch("support-attachments", index, phase, count));
    await markStep("support_files_removed");

    if (shop) {
      currentStep = "remove_barbershop_files";
    await beginStep("remove_barbershop_files");
      for (const bucket of ["barber-photos", "service-photos", "barbershop-logos"]) {
        const paths = await listFiles(admin, bucket, shop.id);
        report.files[bucket] = { removed_count: 0 };
        await removeFiles(admin, bucket, paths,
          (index, phase, count) => checkpointStorageBatch(bucket, index, phase, count));
      }
      await markStep("barbershop_files_removed");

      currentStep = "anonymize_shop_appointment_history";
    await beginStep("anonymize_shop_appointment_history");
      report.records.appointment_history_shop = {
        affected_count: await updateCount("appointment_history", {
          actor_user_id: null, actor_name: "Usuário removido", old_values: null, new_values: null,
        }, (query) => query.eq("barbershop_id", shop.id)),
      };
      await markStep("shop_appointment_history_anonymized");

      currentStep = "anonymize_shop_status_history";
    await beginStep("anonymize_shop_status_history");
      report.records.barbershop_status_history_shop = {
        affected_count: await updateCount("barbershop_status_history", {
          actor_user_id: null, reason: null,
        }, (query) => query.eq("barbershop_id", shop.id)),
      };
      await markStep("shop_status_history_anonymized");
    }

    currentStep = "anonymize_user_appointment_history";
    await beginStep("anonymize_user_appointment_history");
    report.records.appointment_history_user = {
      affected_count: await updateCount("appointment_history", {
        actor_user_id: null, actor_name: "Usuário removido", old_values: null, new_values: null,
      }, (query) => query.eq("actor_user_id", userId)),
    };
    await markStep("user_appointment_history_anonymized");

    currentStep = "anonymize_user_status_history";
    await beginStep("anonymize_user_status_history");
    report.records.barbershop_status_history_user = {
      affected_count: await updateCount("barbershop_status_history", {
        actor_user_id: null, reason: null,
      }, (query) => query.eq("actor_user_id", userId)),
    };
    await markStep("user_status_history_anonymized");

    if (allTicketIds.length) {
      currentStep = "anonymize_ticket_messages";
    await beginStep("anonymize_ticket_messages");
      report.records.support_messages_by_ticket = {
        affected_count: await updateCount("support_messages", {
          sender_user_id: null, body: "Conteúdo removido conforme solicitação de exclusão.",
        }, (query) => query.in("ticket_id", allTicketIds)),
      };
      await markStep("ticket_messages_anonymized");

      currentStep = "anonymize_support_tickets";
    await beginStep("anonymize_support_tickets");
      report.records.support_tickets = {
        affected_count: await updateCount("support_tickets", {
          requester_user_id: null,
          subject: "Solicitação de suporte encerrada",
          description: "Dados pessoais removidos conforme solicitação de exclusão.",
        }, (query) => query.in("id", allTicketIds)),
      };
      await markStep("support_tickets_anonymized");

      currentStep = "delete_ticket_attachment_rows";
    await beginStep("delete_ticket_attachment_rows");
      report.records.support_attachments_by_ticket = {
        affected_count: await deleteCount("support_attachments", (query) => query.in("ticket_id", allTicketIds)),
      };
      await markStep("ticket_attachment_rows_deleted");
    }

    currentStep = "anonymize_user_support_messages";
    await beginStep("anonymize_user_support_messages");
    report.records.support_messages_by_sender = {
      affected_count: await updateCount("support_messages", {
        sender_user_id: null, body: "Conteúdo removido conforme solicitação de exclusão.",
      }, (query) => query.eq("sender_user_id", userId)),
    };
    await markStep("user_support_messages_anonymized");

    currentStep = "delete_user_attachment_rows";
    await beginStep("delete_user_attachment_rows");
    report.records.support_attachments_by_uploader = {
      affected_count: await deleteCount("support_attachments", (query) => query.eq("uploaded_by", userId)),
    };
    await markStep("user_attachment_rows_deleted");

    if (shop) {
      currentStep = "delete_barbershop";
    await beginStep("delete_barbershop");
      const { count, error: shopDeleteError } = await admin.from("barbershops")
        .delete({ count: "exact" }).eq("id", shop.id).eq("owner_user_id", userId).select("id");
      if (shopDeleteError) throw new Error(`Could not delete barbershop data: ${shopDeleteError.message}`);
      if (count !== 1) {
        throw new Error("The owned barbershop was not deleted; account deletion cannot continue.");
      }
      report.records.barbershops = { affected_count: count };
      await markStep("barbershop_deleted");
    }

    currentStep = "delete_auth_user";
    await beginStep("delete_auth_user");
    const { error: authDeleteError } = await admin.auth.admin.deleteUser(userId);
    if (authDeleteError) throw new Error(`Could not delete authentication account: ${authDeleteError.message}`);
    await markStep("auth_user_deleted");

    currentStep = "complete_audit";
    await beginStep("complete_audit");
    const completedAt = new Date().toISOString();
    report.steps.complete_audit = true;
    report.step_details.complete_audit = {
      ...report.step_details.complete_audit,
      status: "completed",
      started_at: report.step_details.complete_audit?.started_at ?? completedAt,
      completed_at: completedAt,
    };
    delete report.current_step;
    report.execution_status = "completed";
    report.finished_at = completedAt;
    await saveReport("completed");
    return json({ success: true });
  } catch (error) {
    const failureCode = error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code).slice(0, 80)
      : "EXECUTION_STEP_FAILED";
    report.execution_status = "paused";
    report.failure_step = currentStep;
    report.failure_code = failureCode;
    report.finished_at = new Date().toISOString();
    try {
      await saveReport("under_review");
    } catch (auditError) {
      console.error("Could not persist deletion audit failure state:", auditError);
    }
    console.error("Account deletion paused at step:", currentStep, "code:", failureCode);
    return json({
      error: "Deletion stopped and requires administrative review before it can continue.",
      status: "under_review",
      failure_step: currentStep,
    }, 500);
  }
}
