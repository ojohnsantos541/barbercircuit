import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { apptIdSchema, editAppointmentSchema, newAppointmentSchema, rangeSchema, statusSchema } from "./appointment-schema";
import { overlaps, spInstant } from "./sp-time";
import { fitsShiftWithBuffer, hasRequiredAppointmentGap } from "./working-shifts";
import { fetchAllRows } from "./paginated-query";
import { appointmentWriteError } from "./appointment-errors";
import { billingDb } from "./billing-db";
import { billingAccess } from "./billing-rules";

type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
async function shopOf({ supabase, userId }: Ctx) {
  const { data, error } = await supabase.from("barbershops").select("id,timezone").eq("owner_user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível carregar sua barbearia.");
  if (!data) throw new Error("Cadastre sua barbearia primeiro.");
  return { id: data.id, timezone: data.timezone || "America/Sao_Paulo" };
}

async function assertBillingAllowsNewAppointments(supabase: Ctx["supabase"], shopId: string) {
  const { data, error } = await billingDb(supabase)
    .from("billing_subscriptions")
    .select("courtesy,courtesy_until,paid_until,trial_ends_at,status")
    .eq("barbershop_id", shopId)
    .maybeSingle();
  if (error || !data) {
    throw new Error("Não foi possível validar sua assinatura. Atualize a página ou tente novamente.");
  }
  if (billingAccess(data) === "expired") {
    throw new Error("Seu período de acesso terminou. Acesse Assinatura para escolher um plano e liberar novos agendamentos.");
  }
}

export const getAppointments = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => rangeSchema.parse(i)).handler(async ({ data, context }) => {
  const { id: shopId } = await shopOf(context);
  try {
    return await fetchAllRows((pageFrom, pageTo) => context.supabase.from("appointments")
      .select("id, customer_id, service_id, starts_at, ends_at, status, price, notes, barber_id, customers!appointments_customer_id_fkey(name,phone), services!appointments_service_id_fkey(name)")
      .eq("barbershop_id", shopId).gte("starts_at", data.from).lt("starts_at", data.to)
      .order("starts_at").order("id").range(pageFrom, pageTo));
  } catch {
    throw new Error("Não foi possível carregar a agenda.");
  }
});

export const createAppointment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => newAppointmentSchema.parse(i)).handler(async ({ data, context }) => {
  const { id: shopId, timezone } = await shopOf(context);
  await assertBillingAllowsNewAppointments(context.supabase, shopId);
  const [serviceResult, barberResult, customerResult] = await Promise.all([
    context.supabase.from("services").select("duration_minutes, price").eq("id", data.service_id).eq("barbershop_id", shopId).eq("active", true).maybeSingle(),
    context.supabase.from("barbers").select("id").eq("id", data.barber_id).eq("barbershop_id", shopId).eq("active", true).maybeSingle(),
    context.supabase.from("customers").select("id").eq("id", data.customer_id).eq("barbershop_id", shopId).maybeSingle(),
  ]);
  if (serviceResult.error || !serviceResult.data) throw new Error("Serviço não encontrado ou inativo.");
  if (barberResult.error || !barberResult.data) throw new Error("Barbeiro não encontrado ou inativo nesta barbearia.");
  if (customerResult.error || !customerResult.data) throw new Error("Cliente não encontrado nesta barbearia.");
  const svc = serviceResult.data;
  if (Number(data.time.slice(3, 5)) % 5 !== 0) throw new Error("Os agendamentos devem começar em intervalos de 5 minutos.");
  const starts = spInstant(data.date, data.time, timezone);
  const ends = new Date(new Date(starts).getTime() + svc.duration_minutes * 60000).toISOString();
  const bufferedEnd = new Date(new Date(ends).getTime() + 5 * 60000).toISOString();
  const bufferStart = new Date(new Date(starts).getTime() - 5 * 60000).toISOString();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- schedule tables are not yet represented in the generated database types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- schedule tables are not yet represented in the generated database types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- schedule tables are not yet represented in the generated database types.
  const availabilityDb = context.supabase as any;
  const { data: dailyAvailability, error: dailyAvailabilityError } = await availabilityDb
    .from("barber_daily_availability").select("is_available,intervals")
    .eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
    .eq("available_date", data.date).maybeSingle();
  if (dailyAvailabilityError) throw new Error("Não foi possível validar a disponibilidade do barbeiro.");
  const periods = dailyAvailability?.is_available ? dailyAvailability.intervals ?? [] : [];
  const localEndDate = new Date(ends);
  const localEndDateKey = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(localEndDate);
  if (localEndDateKey !== data.date || !fitsShiftWithBuffer(data.time, svc.duration_minutes, periods)) {
    throw new Error("O atendimento e o intervalo obrigatório de 5 minutos precisam caber no turno de trabalho.");
  }

  const { data: blocks, error: blocksError } = await availabilityDb.from("barber_time_blocks")
    .select("starts_at,ends_at").eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
    .lt("starts_at", bufferedEnd).gt("ends_at", starts);
  if (blocksError) throw new Error("Não foi possível validar os bloqueios do barbeiro.");
  if ((blocks ?? []).some((block: { starts_at: string; ends_at: string }) => overlaps(starts, bufferedEnd, block.starts_at, block.ends_at))) {
    throw new Error("O barbeiro está indisponível neste horário.");
  }

  const { data: conflictingAppointments, error: conflictError } = await context.supabase
    .from("appointments").select("starts_at, ends_at").eq("barbershop_id", shopId)
    .eq("barber_id", data.barber_id).neq("status", "cancelado")
    .lt("starts_at", bufferedEnd).gt("ends_at", bufferStart);
  if (conflictError) throw new Error("Não foi possível verificar conflitos na agenda. Tente novamente.");
  if (hasRequiredAppointmentGap(new Date(starts).getTime(), new Date(ends).getTime(), conflictingAppointments ?? [])) {
    throw new Error("Este barbeiro precisa de 5 minutos livres entre atendimentos.");
  }

  const r = await context.supabase.from("appointments").insert({ barbershop_id: shopId, customer_id: data.customer_id, service_id: data.service_id, barber_id: data.barber_id, starts_at: starts, ends_at: ends, price: svc.price, notes: data.notes || null }).select("id").single();
  if (r.error) throw appointmentWriteError(r.error, "Não foi possível salvar o agendamento.");
  return r.data;
});


export const updateAppointment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => editAppointmentSchema.parse(i)).handler(async ({ data, context }) => {
  const { id: shopId, timezone } = await shopOf(context);
  const { data: current, error: currentError } = await context.supabase.from("appointments")
    .select("id,status").eq("id", data.id).eq("barbershop_id", shopId).maybeSingle();
  if (currentError || !current) throw new Error("Agendamento não encontrado.");
  if (current.status === "cancelado" || current.status === "concluido") {
    throw new Error("Agendamentos cancelados ou concluídos não podem ser editados.");
  }
  const [serviceResult, barberResult, customerResult] = await Promise.all([
    context.supabase.from("services").select("duration_minutes, price").eq("id", data.service_id).eq("barbershop_id", shopId).eq("active", true).maybeSingle(),
    context.supabase.from("barbers").select("id").eq("id", data.barber_id).eq("barbershop_id", shopId).eq("active", true).maybeSingle(),
    context.supabase.from("customers").select("id").eq("id", data.customer_id).eq("barbershop_id", shopId).maybeSingle(),
  ]);
  if (serviceResult.error || !serviceResult.data) throw new Error("Serviço não encontrado ou inativo.");
  if (barberResult.error || !barberResult.data) throw new Error("Barbeiro não encontrado ou inativo nesta barbearia.");
  if (customerResult.error || !customerResult.data) throw new Error("Cliente não encontrado nesta barbearia.");
  const svc = serviceResult.data;
  if (Number(data.time.slice(3, 5)) % 5 !== 0) throw new Error("Os agendamentos devem começar em intervalos de 5 minutos.");
  const starts = spInstant(data.date, data.time, timezone);
  const ends = new Date(new Date(starts).getTime() + svc.duration_minutes * 60000).toISOString();
  const bufferedEnd = new Date(new Date(ends).getTime() + 5 * 60000).toISOString();
  const bufferStart = new Date(new Date(starts).getTime() - 5 * 60000).toISOString();
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- schedule tables are not yet represented in the generated database types.
  const availabilityDb = context.supabase as any;
  const { data: dailyAvailability, error: dailyAvailabilityError } = await availabilityDb
    .from("barber_daily_availability").select("is_available,intervals")
    .eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
    .eq("available_date", data.date).maybeSingle();
  if (dailyAvailabilityError) throw new Error("Não foi possível validar a disponibilidade do barbeiro.");
  const periods = dailyAvailability?.is_available ? dailyAvailability.intervals ?? [] : [];
  const localEndDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ends));
  if (localEndDate !== data.date || !fitsShiftWithBuffer(data.time, svc.duration_minutes, periods)) {
    throw new Error("O atendimento e o intervalo obrigatório de 5 minutos precisam caber no turno de trabalho.");
  }
  const { data: blocks, error: blocksError } = await availabilityDb.from("barber_time_blocks")
    .select("starts_at,ends_at").eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
    .lt("starts_at", bufferedEnd).gt("ends_at", starts);
  if (blocksError) throw new Error("Não foi possível validar os bloqueios do barbeiro.");
  if ((blocks ?? []).some((block: { starts_at: string; ends_at: string }) => overlaps(starts, bufferedEnd, block.starts_at, block.ends_at))) {
    throw new Error("O barbeiro está indisponível neste horário.");
  }
  const { data: conflicts, error: conflictError } = await context.supabase.from("appointments")
    .select("starts_at,ends_at").eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
    .neq("id", data.id).neq("status", "cancelado")
    .lt("starts_at", bufferedEnd).gt("ends_at", bufferStart);
  if (conflictError) throw new Error("Não foi possível verificar conflitos na agenda. Tente novamente.");
  if (hasRequiredAppointmentGap(new Date(starts).getTime(), new Date(ends).getTime(), conflicts ?? [])) {
    throw new Error("Este barbeiro precisa de 5 minutos livres entre atendimentos.");
  }
  const { data: updated, error } = await context.supabase.from("appointments").update({
    customer_id: data.customer_id, service_id: data.service_id, barber_id: data.barber_id,
    starts_at: starts, ends_at: ends, price: svc.price, notes: data.notes || null,
  }).eq("id", data.id).eq("barbershop_id", shopId).select("id").single();
  if (error) throw appointmentWriteError(error, "Não foi possível atualizar o agendamento.");
  return updated;
});

export const setAppointmentStatus = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => statusSchema.parse(i)).handler(async ({ data, context }) => {
  const { id: shopId } = await shopOf(context);
  const r = await context.supabase.from("appointments").update({ status: data.status }).eq("id", data.id).eq("barbershop_id", shopId).select("id").single();
  if (r.error) throw appointmentWriteError(r.error, "Não foi possível alterar o status.");
  return r.data;
});

export const deleteAppointment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => apptIdSchema.parse(i)).handler(async ({ data, context }) => {
  const { id: shopId } = await shopOf(context);
  const r = await context.supabase.from("appointments").delete().eq("id", data.id).eq("barbershop_id", shopId).select("id").single();
  if (r.error) throw new Error("Não foi possível excluir o agendamento.");
  return r.data;
});

const appointmentHistorySchema = apptIdSchema;

export const getAppointmentHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => appointmentHistorySchema.parse(i))
  .handler(async ({ data, context }) => {
    const { id: shopId } = await shopOf(context);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- appointment_history is not yet represented in the generated database types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- appointment_history is not yet represented in the generated database types.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- appointment_history is not yet represented in the generated database types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- appointment_history is not yet represented in the generated database types.
    const db = context.supabase as any;
    const { data: rows, error } = await db.from("appointment_history")
      .select("id, appointment_id, event_type, actor_name, actor_type, created_at, occurred_at, new_values")
      .eq("barbershop_id", shopId)
      .eq("appointment_id", data.id)
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false });
    if (error) throw new Error("Não foi possível carregar o histórico do agendamento.");
    return rows ?? [];
  });

export const getRecentAppointmentHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { id: shopId } = await shopOf(context);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- appointment_history is not yet represented in the generated database types.
    const db = context.supabase as any;
    const { data: rows, error } = await db.from("appointment_history")
      .select("id, appointment_id, event_type, actor_name, actor_type, created_at, occurred_at, new_values")
      .eq("barbershop_id", shopId)
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(100);
    if (error) throw new Error("Não foi possível carregar o histórico dos agendamentos.");
    return rows ?? [];
  });


const appointmentHistoryDateSchema = (input: unknown) => {
  if (!input || typeof input !== "object" || !("date" in input) || typeof (input as {date?:unknown}).date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test((input as {date:string}).date)) {
    throw new Error("Data inválida para consultar o histórico.");
  }
  return input as { date: string };
};

export const getAppointmentHistoryForDate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(appointmentHistoryDateSchema)
  .handler(async ({ data, context }) => {
    const { id: shopId, timezone } = await shopOf(context);
    const start = spInstant(data.date, "00:00", timezone);
    const nextDate = new Date(data.date + "T12:00:00Z");
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const end = spInstant(nextDate.toISOString().slice(0, 10), "00:00", timezone);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- appointment_history is not yet represented in the generated database types.
    const db = context.supabase as any;
    const selectFields = "id, appointment_id, event_type, actor_name, actor_type, occurred_at, old_values, new_values";
    const [currentResult, previousResult] = await Promise.all([
      db.from("appointment_history")
        .select(selectFields)
        .eq("barbershop_id", shopId)
        .gte("new_values->>starts_at", start)
        .lt("new_values->>starts_at", end),
      db.from("appointment_history")
        .select(selectFields)
        .eq("barbershop_id", shopId)
        .gte("old_values->>starts_at", start)
        .lt("old_values->>starts_at", end),
    ]);
    if (currentResult.error || previousResult.error) {
      throw new Error("Não foi possível carregar o histórico dos atendimentos desta data.");
    }
    const rows = new Map<string, (typeof currentResult.data)[number] & { audit_values: Record<string, unknown> | null }>();
    for (const row of currentResult.data ?? []) {
      rows.set(row.id, { ...row, audit_values: row.new_values });
    }
    for (const row of previousResult.data ?? []) {
      if (!rows.has(row.id)) rows.set(row.id, { ...row, audit_values: row.old_values });
    }
    return [...rows.values()].sort((first, second) =>
      second.occurred_at.localeCompare(first.occurred_at) || second.id.localeCompare(first.id),
    );
  });
