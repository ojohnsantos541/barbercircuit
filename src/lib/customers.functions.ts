import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { customerIdSchema, customerSchema, normalizeCustomerPhone } from "./customer-schema";

type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
const PAGE_SIZE = 1000;

async function shopOf({ supabase, userId }: Ctx) {
  const { data, error } = await supabase.from("barbershops").select("id").eq("owner_user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível carregar sua barbearia.");
  if (!data) throw new Error("Cadastre sua barbearia primeiro.");
  return data.id;
}

export const getCustomers = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const shopId = await shopOf(context);

  // Supabase returns at most the configured page size. Fetch stable, non-overlapping
  // pages so larger shops do not silently lose customers or appointment history.
  const [customers, appointments] = await Promise.all([
    (async () => {
      const all = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await context.supabase.from("customers")
          .select("*")
          .eq("barbershop_id", shopId)
          .order("name")
          .order("id")
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw new Error("Não foi possível carregar os clientes.");
        all.push(...(data ?? []));
        if (!data || data.length < PAGE_SIZE) break;
      }
      return all;
    })(),
    (async () => {
      const all = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await context.supabase.from("appointments")
          .select("id, customer_id, starts_at, status, price, services!appointments_service_id_fkey(name), barbers!appointments_barber_id_fkey(name)")
          .eq("barbershop_id", shopId)
          .not("customer_id", "is", null)
          .order("starts_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw new Error("Não foi possível carregar o histórico dos clientes.");
        all.push(...(data ?? []));
        if (!data || data.length < PAGE_SIZE) break;
      }
      return all;
    })(),
  ]);

  const appointmentsByCustomer = new Map<string, typeof appointments>();
  for (const appointment of appointments) {
    if (!appointment.customer_id) continue;
    const history = appointmentsByCustomer.get(appointment.customer_id) ?? [];
    history.push(appointment);
    appointmentsByCustomer.set(appointment.customer_id, history);
  }

  return customers.map((customer) => ({
    ...customer,
    appointments: appointmentsByCustomer.get(customer.id) ?? [],
  }));
});

export const saveCustomer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => customerSchema.parse(i)).handler(async ({ data, context }) => {
  const shopId = await shopOf(context);
  const { id, ...v } = data;
  const phone = normalizeCustomerPhone(v.phone);
  const normalizedEmail = v.email.trim().toLowerCase();

  if (normalizedEmail) {
    // Check every page: a matching address must not be missed just because the
    // barbershop has more customers than Supabase's default response limit.
    const existing = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data: page, error } = await context.supabase
        .from("customers")
        .select("id,name,email")
        .eq("barbershop_id", shopId)
        .not("email", "is", null)
        .order("id")
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw new Error("Não foi possível verificar se o e-mail já está cadastrado.");
      existing.push(...(page ?? []));
      if (!page || page.length < PAGE_SIZE) break;
    }

    const emailOwner = existing.find(
      (customer) => customer.id !== id && customer.email?.trim().toLowerCase() === normalizedEmail,
    );
    if (emailOwner) {
      throw new Error(`Este e-mail já está cadastrado para ${emailOwner.name}. Confira os dados antes de continuar.`);
    }
  }

  const values = { name: v.name, phone, email: v.email || null, notes: v.notes || null };
  const query = id
    ? context.supabase.from("customers").update(values).eq("id", id).eq("barbershop_id", shopId)
    : context.supabase.from("customers").insert({ ...values, barbershop_id: shopId });
  const result = await query.select("id").single();

  if (
    result.error?.code === "23505" &&
    result.error.message.includes("customers_shop_email_normalized_unique")
  ) {
    throw new Error("Este e-mail já está cadastrado nesta barbearia. Confira os dados e tente novamente.");
  }
  if (result.error) throw new Error("Não foi possível salvar o cliente.");
  return result.data;
});

export const deleteCustomer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => customerIdSchema.parse(i)).handler(async ({ data, context }) => {
  const shopId = await shopOf(context);
  const r = await context.supabase.from("customers").delete().eq("id", data.id).eq("barbershop_id", shopId).select("id").single();
  if (r.error) throw new Error("Não foi possível excluir o cliente.");
  return r.data;
});
