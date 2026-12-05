import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/admin-middleware";
import type { Database } from "@/integrations/supabase/types";

function createPlatformAdminClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_SECRET_KEY"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) throw new Error("A configuração segura do Supabase está incompleta.");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

const inputSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(10).max(50).default(20),
  search: z.string().trim().max(36).default(""),
  status: z.enum(["all", "completed", "pending", "under_review", "approved", "rejected", "cancelled"]).default("all"),
});

export const getPlatformDeletionAudit = createServerFn({ method: "GET" })
  .middleware([requirePlatformAdmin])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }) => {
    const admin = createPlatformAdminClient();
    let query = admin.from("account_deletion_requests")
      .select("id, requester_user_id, barbershop_id, barbershop_name, barbershop_slug, status, requested_at, reviewed_at, completed_at, deletion_started_at, deletion_report, resolution_note, details_expires_at, details_purged_at, retention_hold_until, retention_hold_reason", { count: "exact" })
      .order("requested_at", { ascending: false });

    if (data.status !== "all") query = query.eq("status", data.status);
    const term = data.search.trim();
    if (term) {
      if (!/^[0-9a-f-]{36}$/i.test(term)) throw new Error("A busca deve ser um ID UUID válido.");
      query = query.or(`id.eq.${term},requester_user_id.eq.${term},barbershop_id.eq.${term}`);
    }
    const from = (data.page - 1) * data.pageSize;
    const [{ data: rows, error, count }, { count: failureCount, error: failureCountError }] = await Promise.all([
      query.range(from, from + data.pageSize - 1),
      admin.from("account_deletion_requests")
        .select("id", { count: "exact", head: true })
        .contains("deletion_report", { execution_status: "failed" }),
    ]);
    if (error) {
      console.error("[Platform admin] Failed to load deletion audit:", error.code ?? "UNKNOWN");
      throw new Error("Não foi possível carregar os registros de exclusão.");
    }
    if (failureCountError) {
      console.error("[Platform admin] Failed to count deletion audit failures:", failureCountError.code ?? "UNKNOWN");
      throw new Error("Não foi possível consultar o total de falhas da auditoria.");
    }
    return {
      rows: rows ?? [],
      failureCount: failureCount ?? 0,
      pagination: { page: data.page, pageSize: data.pageSize, total: count ?? 0, totalPages: Math.max(1, Math.ceil((count ?? 0) / data.pageSize)) },
    };
  });
