import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { customerIdSchema, customerSchema, findCustomerByPhone, normalizeCustomerPhone } from "./customer-schema";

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
  const normalizedEmail = v.email.trim().toLowerCase();

  let existingCustomer: { id: string; name: string; phone: string | null; email: string | null; notes: string | null } | null = null;

  if (phone || normalizedEmail) {
    const { data: existing, error: lookupError } = await context.supabase
      .from("customers")
      .select("id,name,phone,email,notes")
      .eq("barbershop_id", shopId);
    if (lookupError) throw new Error("Não foi possível verificar se o cliente já está cadastrado.");

    const phoneMatch = findCustomerByPhone(existing ?? [], phone, id);
    if (phoneMatch.kind === "ambiguous") {
      throw new Error("Encontramos mais de um cadastro com esse telefone. Verifique a lista de clientes antes de continuar.");
    }
    if (phoneMatch.kind === "match") {
      if (id) {
        throw new Error(`Este telefone já pertence a ${phoneMatch.customer.name}. Abra o cadastro existente para atualizar os dados sem duplicar o cliente.`);
      }
      existingCustomer = phoneMatch.customer;
    }

    const emailOwner = normalizedEmail
      ? (existing ?? []).find((customer) => customer.id !== id && customer.id !== existingCustomer?.id && customer.email?.trim().toLowerCase() === normalizedEmail)
      : undefined;
    if (emailOwner) {
      throw new Error(`Este e-mail já está cadastrado para ${emailOwner.name}. Confira os dados antes de continuar.`);
    }
  }

  const values = {
    name: v.name,
    phone,
    email: v.email || (existingCustomer?.email ?? null),
    notes: v.notes || (existingCustomer?.notes ?? null),
  };
  const q = id
    ? context.supabase.from("customers").update({ ...values, email: v.email || null, notes: v.notes || null }).eq("id", id).eq("barbershop_id", shopId)
    : existingCustomer
      ? context.supabase.from("customers").update(values).eq("id", existingCustomer.id).eq("barbershop_id", shopId)
      : context.supabase.from("customers").insert({ ...values, barbershop_id: shopId });
  const r = await q.select("id").single();
  if (r.error?.code === "23505") {
    throw new Error("Este telefone ou e-mail já está vinculado a outro cadastro. Confira os dados e tente novamente.");
  }
  if (r.error) throw new Error("Não foi possível salvar o cliente.");
  return { id: r.data.id, reused: Boolean(existingCustomer) };
});

export const deleteCustomer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => customerIdSchema.parse(i)).handler(async ({ data, context }) => {
  const shopId = await shopOf(context);
  const r = await context.supabase.from("customers").delete().eq("id", data.id).eq("barbershop_id", shopId).select("id").single();
  if (r.error) throw new Error("Não foi possível excluir o cliente.");
  return r.data;
});
