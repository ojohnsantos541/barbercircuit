/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase generated client/context is dynamically typed in this module. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { spInstant } from "./sp-time";

const interval = z.object({
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
const saveSchema = z.object({
  barber_id: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  is_available: z.boolean(),
  intervals: z.array(interval).max(48),
});
const monthSchema = z.object({
  barber_id: z.string().uuid(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

async function ownerShop(ctx: any) {
  const { data, error } = await ctx.supabase.from("barbershops").select("id,timezone")
    .eq("owner_user_id", ctx.userId).maybeSingle();
  if (error || !data) throw new Error("Não foi possível identificar sua barbearia.");
  return { id: data.id as string, timezone: data.timezone || "America/Sao_Paulo" };
}

export const getDailyBarberAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => monthSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { id: shopId, timezone } = await ownerShop(context);
    const db = context.supabase as any;
    const [barber, daily, weekly, blocks] = await Promise.all([
      db.from("barbers").select("id").eq("id", data.barber_id).eq("barbershop_id", shopId).maybeSingle(),
      db.from("barber_daily_availability").select("id,barber_id,available_date,is_available,intervals")
        .eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
        .gte("available_date", data.from).lte("available_date", data.to).order("available_date"),
      db.from("barber_weekly_hours").select("day_of_week,start_time,end_time")
        .eq("barbershop_id", shopId).eq("barber_id", data.barber_id).order("day_of_week").order("start_time"),
      db.from("barber_time_blocks").select("id,starts_at,ends_at,reason")
        .eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
        .lt("starts_at", spInstant(data.to, "23:59", timezone)).gt("ends_at", spInstant(data.from, "00:00", timezone)),
    ]);
    if (barber.error || !barber.data) throw new Error("Profissional não encontrado nesta barbearia.");
    if (daily.error || weekly.error || blocks.error) throw new Error("Não foi possível carregar o calendário.");
    return { daily: daily.data ?? [], weekly: weekly.data ?? [], blocks: blocks.data ?? [], timezone };
  });

export const saveDailyBarberAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => saveSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { id: shopId, timezone } = await ownerShop(context);
    const db = context.supabase as any;
    const { data: barber, error: barberError } = await db.from("barbers").select("id")
      .eq("id", data.barber_id).eq("barbershop_id", shopId).maybeSingle();
    if (barberError || !barber) throw new Error("Profissional não encontrado nesta barbearia.");

    const sorted = [...data.intervals].sort((a,b) => a.start_time.localeCompare(b.start_time));
    const isAvailable = data.is_available && sorted.length > 0;
    for (let i=0; i<sorted.length; i++) {
      if (sorted[i]!.start_time >= sorted[i]!.end_time) throw new Error("O horário final precisa ser posterior ao inicial.");
      if (i>0 && sorted[i-1]!.end_time > sorted[i]!.start_time) throw new Error("Existem períodos sobrepostos.");
    }

    const from = spInstant(data.date, "00:00", timezone);
    const next = new Date(data.date + "T12:00:00Z");
    next.setUTCDate(next.getUTCDate()+1);
    const to = spInstant(next.toISOString().slice(0,10), "00:00", timezone);
    const { data: appointments, error: appointmentsError } = await db.from("appointments")
      .select("starts_at,ends_at,status").eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
      .neq("status", "cancelado").lt("starts_at", to).gt("ends_at", from);
    if (appointmentsError) throw new Error("Não foi possível verificar os agendamentos existentes.");
    for (const appointment of appointments ?? []) {
      const start = new Date(appointment.starts_at).getTime();
      const end = new Date(appointment.ends_at).getTime();
      const fits = isAvailable && sorted.some((period) =>
        start >= new Date(spInstant(data.date, period.start_time, timezone)).getTime() &&
        end <= new Date(spInstant(data.date, period.end_time, timezone)).getTime());
      if (!fits) throw new Error("Este dia possui agendamentos fora dos novos horários. Preserve os horários desses atendimentos antes de salvar.");
    }

    const { error } = await db.from("barber_daily_availability").upsert({
      barbershop_id: shopId,
      barber_id: data.barber_id,
      available_date: data.date,
      is_available: isAvailable,
      intervals: isAvailable ? sorted : [],
      updated_at: new Date().toISOString(),
    }, { onConflict: "barber_id,available_date" });
    if (error) throw new Error("Não foi possível salvar a disponibilidade deste dia.");
    return { saved: true };
  });
