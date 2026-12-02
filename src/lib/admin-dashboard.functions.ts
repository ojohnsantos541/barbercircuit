/* eslint-disable prettier/prettier -- legacy file formatting is outside this change; new aggregation code is type-checked. */
import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/admin-middleware";
import type { Database } from "@/integrations/supabase/types";

function createPlatformAdminClient() {
  const supabaseUrl = process.env["SUPABASE_URL"];
  const secretKey = process.env["SUPABASE_SECRET_KEY"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];

  if (!supabaseUrl || !secretKey) {
    throw new Error("A chave secreta do Supabase ainda não foi configurada no servidor.");
  }

  // This privileged client is created only inside server handlers.
  // Never move the secret key to a VITE_ variable or browser code.
  return createClient<Database>(supabaseUrl, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

const dashboardInputSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(10).max(50).default(10),
  status: z.enum(["all", "active", "inactive"]).default("all"),
  search: z.string().trim().max(100).default(""),
  sort: z.enum(["newest", "oldest", "name_asc"]).default("newest"),
});

export const getPlatformAdminDashboard = createServerFn({ method: "GET" })
  .middleware([requirePlatformAdmin])
  .inputValidator((input: unknown) => dashboardInputSchema.parse(input))
  .handler(async ({ data }) => {
    const adminClient = createPlatformAdminClient();
    const [shopsResult, activeShopsResult, inactiveShopsResult, barbersResult, appointmentsResult] =
      await Promise.all([
        adminClient.from("barbershops").select("id", { count: "exact", head: true }),
        adminClient
          .from("barbershops")
          .select("id", { count: "exact", head: true })
          .eq("is_active", true),
        adminClient
          .from("barbershops")
          .select("id", { count: "exact", head: true })
          .eq("is_active", false),
        adminClient.from("barbers").select("id", { count: "exact", head: true }),
        adminClient.from("appointments").select("id", { count: "exact", head: true }),
      ]);

    const totalsError =
      shopsResult.error ??
      activeShopsResult.error ??
      inactiveShopsResult.error ??
      barbersResult.error ??
      appointmentsResult.error;

    if (totalsError) {
      console.error(
        "[Platform admin] Failed to load dashboard totals:",
        totalsError.code ?? "UNKNOWN",
      );
      throw new Error("Não foi possível carregar os indicadores administrativos.");
    }

    let shopsQuery = adminClient
      .from("barbershops")
      .select("id, name, address, phone, slug, created_at, is_active, owner_user_id", {
        count: "exact",
      });

    if (data.status === "active") shopsQuery = shopsQuery.eq("is_active", true);
    if (data.status === "inactive") shopsQuery = shopsQuery.eq("is_active", false);

    const term = data.search
      .trim()
      .replace(/[%,_()]/g, " ")
      .replace(/\\s+/g, " ")
      .trim();
    if (term) {
      const profileMatches = await adminClient
        .from("profiles")
        .select("id")
        .ilike("full_name", `%${term}%`)
        .limit(500);
      if (profileMatches.error) {
        console.error(
          "[Platform admin] Failed to search owners:",
          profileMatches.error.code ?? "UNKNOWN",
        );
        throw new Error("Não foi possível pesquisar os proprietários.");
      }
      const ownerIds = (profileMatches.data ?? []).map((profile) => profile.id);
      const conditions = [
        `name.ilike.%${term}%`,
        `address.ilike.%${term}%`,
        `phone.ilike.%${term}%`,
        `slug.ilike.%${term}%`,
        ...ownerIds.map((id) => `owner_user_id.eq.${id}`),
      ];
      shopsQuery = shopsQuery.or(conditions.join(","));
    }

    if (data.sort === "oldest") shopsQuery = shopsQuery.order("created_at", { ascending: true });
    else if (data.sort === "name_asc") shopsQuery = shopsQuery.order("name", { ascending: true });
    else shopsQuery = shopsQuery.order("created_at", { ascending: false });

    const from = (data.page - 1) * data.pageSize;
    const {
      data: shops,
      error: shopsError,
      count,
    } = await shopsQuery.range(from, from + data.pageSize - 1);

    if (shopsError) {
      console.error("[Platform admin] Failed to load shops:", shopsError.code ?? "UNKNOWN");
      throw new Error("Não foi possível carregar a lista de barbearias.");
    }

    const ownerIds = [...new Set((shops ?? []).map((shop) => shop.owner_user_id))];
    const ownersResult = ownerIds.length
      ? await adminClient.from("profiles").select("id, full_name").in("id", ownerIds)
      : { data: [], error: null };
    if (ownersResult.error) {
      console.error(
        "[Platform admin] Failed to load owner names:",
        ownersResult.error.code ?? "UNKNOWN",
      );
      throw new Error("Não foi possível carregar os proprietários das barbearias.");
    }
    const ownerNames = new Map(
      (ownersResult.data ?? []).map((owner) => [owner.id, owner.full_name]),
    );
    const shopsWithOwners = (shops ?? []).map(({ owner_user_id: _ownerId, ...shop }) => ({
      ...shop,
      owner_name: ownerNames.get(_ownerId) ?? "Nome não informado",
    }));

    const currentMonth = new Date();
    const monthStarts = Array.from({ length: 6 }, (_, index) => {
      const monthOffset = 5 - index;
      return new Date(
        Date.UTC(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth() - monthOffset, 1),
      );
    });

    const monthlyTrends = await Promise.all(
      monthStarts.map(async (monthStart) => {
        const nextMonth = new Date(
          Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1),
        );
        const [monthlyShops, monthlyAppointments] = await Promise.all([
          adminClient
            .from("barbershops")
            .select("id", { count: "exact", head: true })
            .gte("created_at", monthStart.toISOString())
            .lt("created_at", nextMonth.toISOString()),
          adminClient
            .from("appointments")
            .select("id", { count: "exact", head: true })
            .gte("created_at", monthStart.toISOString())
            .lt("created_at", nextMonth.toISOString()),
        ]);

        if (monthlyShops.error || monthlyAppointments.error) {
          console.error(
            "[Platform admin] Failed to load monthly trends:",
            monthlyShops.error?.code ?? monthlyAppointments.error?.code ?? "UNKNOWN",
          );
          throw new Error("Não foi possível carregar os gráficos da plataforma.");
        }

        return {
          month: new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" })
            .format(monthStart)
            .replace(".", ""),
          shops: monthlyShops.count ?? 0,
          appointments: monthlyAppointments.count ?? 0,
        };
      }),
    );

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const allShopRecords: Array<{
      id: string;
      name: string;
      created_at: string;
      is_active: boolean;
    }> = [];
    const shopPageSize = 1000;
    let shopOffset = 0;

    while (true) {
      const shopPage = await adminClient
        .from("barbershops")
        .select("id, name, created_at, is_active")
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(shopOffset, shopOffset + shopPageSize - 1);

      if (shopPage.error) {
        console.error(
          "[Platform admin] Failed to load shop engagement:",
          shopPage.error.code ?? "UNKNOWN",
        );
        throw new Error("Não foi possível calcular os indicadores de atividade.");
      }

      allShopRecords.push(...(shopPage.data ?? []));
      if ((shopPage.data ?? []).length < shopPageSize) break;
      shopOffset += shopPageSize;
    }

    const recentAppointmentShopIds = new Set<string>();
    const appointmentPageSize = 1000;
    let appointmentOffset = 0;

    while (true) {
      const appointmentPage = await adminClient
        .from("appointments")
        .select("barbershop_id")
        .gte("created_at", thirtyDaysAgo.toISOString())
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(appointmentOffset, appointmentOffset + appointmentPageSize - 1);

      if (appointmentPage.error) {
        console.error(
          "[Platform admin] Failed to load recent appointment activity:",
          appointmentPage.error.code ?? "UNKNOWN",
        );
        throw new Error("Não foi possível calcular os indicadores de atividade.");
      }

      for (const appointment of appointmentPage.data ?? []) {
        recentAppointmentShopIds.add(appointment.barbershop_id);
      }

      if ((appointmentPage.data ?? []).length < appointmentPageSize) break;
      appointmentOffset += appointmentPageSize;
    }

    const activeShopRecords = allShopRecords.filter((shop) => shop.is_active);
    const shopsWithRecentActivity = activeShopRecords.filter((shop) =>
      recentAppointmentShopIds.has(shop.id),
    );
    const shopsNeedingAttention = activeShopRecords
      .filter((shop) => !recentAppointmentShopIds.has(shop.id))
      .slice(0, 8);
    const newShops = (allShopsResult.data ?? []).filter(
      (shop) => new Date(shop.created_at) >= thirtyDaysAgo,
    );
    const activeNewShops = newShops.filter((shop) => shop.is_active);
    const activatedNewShops = activeNewShops.filter((shop) =>
      recentAppointmentShopIds.has(shop.id),
    );

    const engagement = {
      activeShopsWithRecentActivity: shopsWithRecentActivity.length,
      retentionRate: activeShopRecords.length
        ? Math.round((shopsWithRecentActivity.length / activeShopRecords.length) * 100)
        : 0,
      shopsNeedingAttention: activeShopRecords.length - shopsWithRecentActivity.length,
      attentionShops: shopsNeedingAttention.map((shop) => ({
        id: shop.id,
        name: shop.name,
        createdAt: shop.created_at,
      })),
      newShopsLast30Days: newShops.length,
      newShopActivationRate: activeNewShops.length
        ? Math.round((activatedNewShops.length / activeNewShops.length) * 100)
        : 0,
      activeNewShops: activeNewShops.length,
      activatedNewShops: activatedNewShops.length,
    };

    return {
      monthlyTrends,
      engagement,
      totals: {
        shops: shopsResult.count ?? 0,
        activeShops: activeShopsResult.count ?? 0,
        inactiveShops: inactiveShopsResult.count ?? 0,
        barbers: barbersResult.count ?? 0,
        appointments: appointmentsResult.count ?? 0,
      },
      shops: shopsWithOwners,
      pagination: {
        page: data.page,
        pageSize: data.pageSize,
        total: count ?? 0,
        totalPages: Math.max(1, Math.ceil((count ?? 0) / data.pageSize)),
      },
    };
  });

const shopDetailsSchema = z.object({
  shopId: z.string().uuid(),
});

export const getPlatformAdminShopDetails = createServerFn({ method: "GET" })
  .middleware([requirePlatformAdmin])
  .inputValidator((input: unknown) => shopDetailsSchema.parse(input))
  .handler(async ({ data }) => {
    const adminClient = createPlatformAdminClient();
    const { data: shop, error: shopError } = await adminClient
      .from("barbershops")
      .select(
        "id,name,slug,address,phone,slogan,logo_url,public_hours_text,timezone,created_at,updated_at,is_active,owner_user_id",
      )
      .eq("id", data.shopId)
      .maybeSingle();

    if (shopError || !shop) {
      throw new Error("Não foi possível localizar os detalhes desta barbearia.");
    }

    const [
      profileResult,
      ownerResult,
      barbersResult,
      servicesResult,
      customersResult,
      appointmentsResult,
      historyResult,
    ] = await Promise.all([
      adminClient.from("profiles").select("full_name").eq("id", shop.owner_user_id).maybeSingle(),
      adminClient.auth.admin.getUserById(shop.owner_user_id),
      adminClient
        .from("barbers")
        .select("id", { count: "exact", head: true })
        .eq("barbershop_id", shop.id),
      adminClient
        .from("services")
        .select("id", { count: "exact", head: true })
        .eq("barbershop_id", shop.id),
      adminClient
        .from("customers")
        .select("id", { count: "exact", head: true })
        .eq("barbershop_id", shop.id),
      adminClient
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("barbershop_id", shop.id),
      adminClient
        .from("barbershop_status_history")
        .select("id,previous_is_active,new_is_active,reason,created_at,actor_user_id")
        .eq("barbershop_id", shop.id)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    const failed =
      profileResult.error ??
      ownerResult.error ??
      barbersResult.error ??
      servicesResult.error ??
      customersResult.error ??
      appointmentsResult.error ??
      historyResult.error;

    if (failed) {
      console.error("[Platform admin] Failed to load shop details:", failed.code ?? "UNKNOWN");
      throw new Error("Não foi possível carregar todos os detalhes da barbearia.");
    }

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const activityMonthStarts = Array.from({ length: 6 }, (_, index) =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - index), 1)),
    );
    const [recentAppointments, latestAppointment, monthlyActivity] = await Promise.all([
      adminClient
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("barbershop_id", shop.id)
        .gte("created_at", thirtyDaysAgo.toISOString()),
      adminClient
        .from("appointments")
        .select("created_at")
        .eq("barbershop_id", shop.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      Promise.all(
        activityMonthStarts.map(async (monthStart) => {
          const nextMonth = new Date(
            Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1),
          );
          const result = await adminClient
            .from("appointments")
            .select("id", { count: "exact", head: true })
            .eq("barbershop_id", shop.id)
            .gte("created_at", monthStart.toISOString())
            .lt("created_at", nextMonth.toISOString());
          return { result, monthStart };
        }),
      ),
    ]);

    const activityError =
      recentAppointments.error ??
      latestAppointment.error ??
      monthlyActivity.find(({ result }) => result.error)?.result.error;
    if (activityError) {
      console.error(
        "[Platform admin] Failed to load shop activity:",
        activityError.code ?? "UNKNOWN",
      );
      throw new Error("Não foi possível carregar a atividade desta barbearia.");
    }

    const activity = {
      appointmentsLast30Days: recentAppointments.count ?? 0,
      lastAppointmentCreatedAt: latestAppointment.data?.created_at ?? null,
      monthlyAppointments: monthlyActivity.map(({ result, monthStart }) => ({
        month: new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" })
          .format(monthStart)
          .replace(".", ""),
        appointments: result.count ?? 0,
      })),
    };

    return {
      shop,
      owner: {
        name: profileResult.data?.full_name ?? "Nome não informado",
        email: ownerResult.data.user?.email ?? "E-mail não disponível",
      },
      totals: {
        barbers: barbersResult.count ?? 0,
        services: servicesResult.count ?? 0,
        customers: customersResult.count ?? 0,
        appointments: appointmentsResult.count ?? 0,
      },
      statusHistory: historyResult.data ?? [],
      activity,
    };
  });

const updateShopStatusSchema = z.object({
  shopId: z.string().uuid(),
  isActive: z.boolean(),
  reason: z.string().trim().max(300).optional(),
});

export const setPlatformAdminShopStatus = createServerFn({ method: "POST" })
  .middleware([requirePlatformAdmin])
  .inputValidator((input: unknown) => updateShopStatusSchema.parse(input))
  .handler(async ({ data, context }) => {
    const adminClient = createPlatformAdminClient();
    const { data: result, error } = await adminClient.rpc("admin_set_barbershop_status", {
      _shop_id: data.shopId,
      _is_active: data.isActive,
      _admin_user_id: context.adminUserId,
      ...(data.reason?.trim() ? { _reason: data.reason.trim() } : {}),
    });

    if (error || !result?.[0]) {
      console.error("[Platform admin] Failed to change shop status:", error?.code ?? "UNKNOWN");
      throw new Error("Não foi possível alterar o status da barbearia. Tente novamente.");
    }

    return result[0];
  });
