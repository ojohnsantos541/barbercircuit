import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { requirePlatformAdmin } from "@/lib/admin-middleware";
import type { Database } from "@/integrations/supabase/types";

export const getPlatformAdminDashboard = createServerFn({ method: "GET" })
  .middleware([requirePlatformAdmin])
  .handler(async () => {
    const supabaseUrl = process.env["SUPABASE_URL"];
    const secretKey =
      process.env["SUPABASE_SECRET_KEY"] ??
      process.env["SUPABASE_SERVICE_ROLE_KEY"];

    if (!supabaseUrl || !secretKey) {
      throw new Error("A chave secreta do Supabase ainda não foi configurada no servidor.");
    }

    // This privileged client is created only inside the server handler.
    // Never move the secret key to a VITE_ variable or browser code.
    const adminClient = createClient<Database>(supabaseUrl, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const [shopsResult, barbersResult, appointmentsResult, recentShopsResult] =
      await Promise.all([
        adminClient.from("barbershops").select("id", { count: "exact", head: true }),
        adminClient.from("barbers").select("id", { count: "exact", head: true }),
        adminClient.from("appointments").select("id", { count: "exact", head: true }),
        adminClient
          .from("barbershops")
          .select("id, name, address, phone, slug, created_at")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

    const firstError =
      shopsResult.error ??
      barbersResult.error ??
      appointmentsResult.error ??
      recentShopsResult.error;

    if (firstError) {
      console.error("[Platform admin] Failed to load dashboard data:", firstError.message);
      throw new Error("Não foi possível carregar os dados administrativos.");
    }

    return {
      totals: {
        shops: shopsResult.count ?? 0,
        barbers: barbersResult.count ?? 0,
        appointments: appointmentsResult.count ?? 0,
      },
      shops: recentShopsResult.data ?? [],
    };
  });
