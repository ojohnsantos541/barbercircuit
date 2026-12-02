import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { customerIdSchema, customerSchema, normalizeCustomerPhone } from "./customer-schema";

type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
async function shopOf({ supabase, userId }: Ctx) {
  const { data, error } = await supabase.from("barbershops").select("id").eq("owner_user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível carregar sua barbearia.");
  if (!data) throw new Error("Cadastre sua barbearia primeiro.");
  return data.id;
}

export const getCustomers = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const shopId = await shopOf(context);
  const [customersResult, appointmentsResult] = await Promise.all([
    context.supabase.from("customers")
      .select("*")
      .eq("barbershop_id", shopId)
      .order("name")
      .limit(1000),
    context.supabase.from("appointments")
      .select("id, customer_id, starts_at, status, price, services!appointments_service_id_fkey(name), barbers!appointments_barber_id_fkey(name)")
      .eq("barbershop_id", shopId)
      .not("customer_id", "is", null)
      .order("starts_at", { ascending: false })
      .limit(2000),
  ]);
  if (customersResult.error || appointmentsResult.error) {
    throw new Error("Não foi possível carregar os clientes.");
  }

  const appointmentsByCustomer = new Map<string, NonNullable<typeof appointmentsResult.data>>();
  for (const appointment of appointmentsResult.data ?? []) {
    if (!appointment.customer_id) continue;
    const history = appointmentsByCustomer.get(appointment.customer_id) ?? [];
    history.push(appointment);
    appointmentsByCustomer.set(appointment.customer_id, history);
  }

  return (customersResult.data ?? []).map((customer) => ({
    ...customer,
    appointments: appointmentsByCustomer.get(customer.id) ?? [],
  }));
});

export const saveCustomer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => customerSchema.parse(i)).handler(async ({ data, context }) => {
  const shopId = await shopOf(context);
  const { id, ...v } = data;
  const phone = normalizeCustomerPhone(v.phone);
  if (phone) {
    const { data: existing, error: lookupError } = await context.supabase
      .from("customers")
      .select("id,name,phone")
      .eq("barbershop_id", shopId);
    if (lookupError) throw new Error("Não foi possível verificar se o telefone já está cadastrado.");
    const duplicate = (existing ?? []).find((customer) =>
      customer.id !== id && normalizeCustomerPhone(customer.phone ?? "") === phone
    );
    if (duplicate) {
      throw new Error(`Este telefone já está cadastrado para ${duplicate.name}. Abra o cadastro existente para editar os dados.`);
    }
  }

  const values = { name: v.name, phone, email: v.email || null, notes: v.notes || null };
  const q = id
    ? context.supabase.from("customers").update(values).eq("id", id).eq("barbershop_id", shopId)
    : context.supabase.from("customers").insert({ ...values, barbershop_id: shopId });
  const r = await q.select("id").single();
  if (r.error?.code === "23505") {
    throw new Error("Este telefone já está cadastrado. Abra o cadastro existente para editar os dados.");
  }
  if (r.error) throw new Error("Não foi possível salvar o cliente.");
  return r.data;
});

export const inviteCustomerAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ customerId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const shopId = await shopOf(context);
    const [shopResult, customerResult] = await Promise.all([
      context.supabase.from("barbershops").select("slug,is_active").eq("id", shopId).maybeSingle(),
      context.supabase
        .from("customers")
        .select("id,name,email,user_id")
        .eq("id", data.customerId)
        .eq("barbershop_id", shopId)
        .maybeSingle(),
    ]);
    const { data: shop, error: shopError } = shopResult;
    const { data: customer, error: customerError } = customerResult;

    if (shopError || !shop) throw new Error("Não foi possível localizar sua barbearia.");
    if (!shop.is_active) throw new Error("A barbearia está temporariamente indisponível para novos convites.");
    if (customerError || !customer) throw new Error("Cliente não encontrado nesta barbearia.");
    if (customer.user_id) return { status: "already_linked" as const };
    if (!customer.email?.trim()) {
      throw new Error("Adicione um e-mail ao cadastro do cliente antes de enviar o convite.");
    }

    const request = getRequest();
    if (!request?.url) throw new Error("Não foi possível preparar o link de ativação.");
    const redirect = new URL("/reset-password", request.url);
    redirect.searchParams.set("redirect", `/b/${encodeURIComponent(shop.slug)}`);
    redirect.searchParams.set("setup", "invite");

    try {
      // The service-role client is loaded only inside this server handler.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: inviteError } = await supabaseAdmin.auth.admin.inviteUserByEmail(
        customer.email.trim().toLowerCase(),
        {
          redirectTo: redirect.toString(),
          data: { full_name: customer.name },
        },
      );

      if (inviteError) {
        const message = inviteError.message.toLowerCase();
        if (
          message.includes("already registered") ||
          message.includes("already been registered") ||
          message.includes("user_already_exists")
        ) {
          return { status: "account_exists" as const };
        }
        console.error("[Customer invite] Supabase invitation failed:", inviteError.message);
        throw new Error("Não foi possível enviar o convite. Verifique a configuração de e-mail e tente novamente.");
      }
    } catch (cause) {
      if (cause instanceof Error && cause.message.startsWith("Não foi possível enviar")) throw cause;
      console.error("[Customer invite] Invitation could not be completed:", cause);
      throw new Error("Não foi possível enviar o convite. Tente novamente mais tarde.");
    }

    return { status: "sent" as const };
  });

export const deleteCustomer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => customerIdSchema.parse(i)).handler(async ({ data, context }) => {
  const shopId = await shopOf(context);
  const r = await context.supabase.from("customers").delete().eq("id", data.id).eq("barbershop_id", shopId).select("id").single();
  if (r.error) throw new Error("Não foi possível excluir o cliente.");
  return r.data;
});