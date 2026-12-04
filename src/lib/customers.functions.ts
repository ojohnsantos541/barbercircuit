import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { customerIdSchema, customerSchema, normalizeCustomerPhone } from "./customer-schema";
import { fetchAllPages } from "./fetch-all-pages";

type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
async function shopOf({ supabase, userId }: Ctx) {
  const { data, error } = await supabase.from("barbershops").select("id").eq("owner_user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível carregar sua barbearia.");
  if (!data) throw new Error("Cadastre sua barbearia primeiro.");
  return data.id;
}

export const getCustomers = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const shopId = await shopOf(context);
  const [customers, appointments] = await Promise.all([
    fetchAllPages(async (from, to) => await context.supabase.from("customers")
      .select("*")
      .eq("barbershop_id", shopId)
      .order("name")
      .order("id")
      .range(from, to)),
    fetchAllPages(async (from, to) => await context.supabase.from("appointments")
      .select("id, customer_id, starts_at, status, price, services!appointments_service_id_fkey(name), barbers!appointments_barber_id_fkey(name)")
      .eq("barbershop_id", shopId)
      .not("customer_id", "is", null)
      .order("starts_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to)),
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
    const existing = await fetchAllPages(async (from, to) => await context.supabase
      .from("customers")
      .select("id,name,email")
      .eq("barbershop_id", shopId)
      .order("id")
      .range(from, to));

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

  if (result.error?.code === "23505") {
    throw new Error("Este e-mail já está vinculado a outro cadastro. Confira os dados e tente novamente.");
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
