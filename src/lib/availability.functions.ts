/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase generated client/context is dynamically typed in this module. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { spInstant } from "./sp-time";
import { fetchAllRows } from "./paginated-query";
import { normalizeWorkingPeriods } from "./working-shifts";

const blockSchema = z.object({
  barber_id: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  all_day: z.boolean(),
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  reason: z.string().trim().max(160).optional().default(""),
});
const idSchema = z.object({ id: z.string().uuid() });
const intervalSchema = z.object({
  id: z.string().uuid().optional(),
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
const weeklySchema = z.object({
  barber_id: z.string().uuid(),
  days: z.array(z.object({
    day_of_week: z.number().int().min(0).max(6),
    intervals: z.array(intervalSchema).max(12),
  })).length(7),
});

type TimeBlock = { id: string; barber_id: string; starts_at: string; ends_at: string; reason: string | null };
type WeeklyHour = { id: string; barber_id: string; day_of_week: number; start_time: string; end_time: string };
type BarberOption = { id: string; name: string; active: boolean };
type PageResult<T> = { data: T[] | null; error: { message: string } | null };

async function ownerShop(ctx: any) {
  const { data, error } = await ctx.supabase.from("barbershops").select("id,timezone").eq("owner_user_id", ctx.userId).maybeSingle();
  if (error || !data) throw new Error("Não foi possível identificar sua barbearia.");
  return { id: data.id as string, timezone: data.timezone || "America/Sao_Paulo" };
}
function instant(date: string, time: string, timezone: string) { return spInstant(date, time, timezone); }
function overlaps(a: string, b: string, c: string, d: string) {
  return new Date(a).getTime() < new Date(d).getTime() && new Date(c).getTime() < new Date(b).getTime();
}
function nextDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + 1)).toISOString().slice(0, 10);
}

export const getBarberAvailability = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { id: shopId, timezone } = await ownerShop(context);
  const db = context.supabase as any;
  const now = new Date().toISOString();
  const [blocks, barbersResult, hoursResult, dailyResult] = await Promise.all([
    fetchAllRows<TimeBlock>((pageFrom, pageTo) => db.from("barber_time_blocks")
      .select("id,barber_id,starts_at,ends_at,reason")
      .eq("barbershop_id", shopId).gt("ends_at", now)
      .order("starts_at").order("id").range(pageFrom, pageTo) as PromiseLike<PageResult<TimeBlock>>),
    db.from("barbers").select("id,name,active").eq("barbershop_id", shopId).order("name"),
    db.from("barber_weekly_hours").select("id,barber_id,day_of_week,start_time,end_time")
      .eq("barbershop_id", shopId).order("day_of_week").order("start_time"),
    db.from("barber_daily_availability").select("id,barber_id,available_date,is_available,intervals")
      .eq("barbershop_id", shopId).order("available_date"),
  ]);
  if (barbersResult.error) throw new Error("Não foi possível carregar os profissionais.");
  if (hoursResult.error) throw new Error("Não foi possível carregar os horários semanais.");
  if (dailyResult.error) throw new Error("Não foi possível carregar o calendário mensal.");
  const barbers: BarberOption[] = (barbersResult.data ?? []).map((b: BarberOption) => ({
    id: b.id, name: b.name, active: b.active,
  }));
  return { blocks, barbers, hours: (hoursResult.data ?? []) as WeeklyHour[], daily: dailyResult.data ?? [], timezone };
});

export const saveBarberWeeklyHours = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => weeklySchema.parse(i))
  .handler(async ({ data, context }) => {
    const { id: shopId, timezone } = await ownerShop(context);
    const db = context.supabase as any;
    const dayNumbers = data.days.map((day) => day.day_of_week);
    if (new Set(dayNumbers).size !== 7) throw new Error("A configuração precisa conter os sete dias da semana.");
    for (const day of data.days) {
      const sorted = [...day.intervals].sort((a, b) => a.start_time.localeCompare(b.start_time));
      const effective = normalizeWorkingPeriods(sorted);
      for (let index = 0; index < sorted.length; index += 1) {
        const interval = sorted[index]!;
        if (interval.start_time >= interval.end_time) throw new Error("O fim de cada expediente precisa ser posterior ao início.");
        if (effective[index]!.start_time >= effective[index]!.end_time) {
          throw new Error("Este expediente é curto demais para formar um intervalo de 5 minutos após o ajuste automático.");
        }
        if (index > 0 && sorted[index - 1]!.end_time > interval.start_time) throw new Error("Existem expedientes sobrepostos no mesmo dia.");
      }
    }
    const { data: barber, error: barberError } = await db.from("barbers")
      .select("id").eq("id", data.barber_id).eq("barbershop_id", shopId).maybeSingle();
    if (barberError || !barber) throw new Error("Profissional não encontrado nesta barbearia.");

    const { data: futureAppointments, error: futureAppointmentsError } = await db.from("appointments")
      .select("starts_at,ends_at").eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
      .neq("status", "cancelado").gt("starts_at", new Date().toISOString());
    if (futureAppointmentsError) throw new Error("Não foi possível proteger os agendamentos existentes.");
    const { data: dateOverrides, error: overridesError } = await db.from("barber_daily_availability")
      .select("available_date,is_available,intervals").eq("barbershop_id", shopId)
      .eq("barber_id", data.barber_id).gte("available_date", new Date().toLocaleDateString("en-CA", { timeZone: timezone }));
    if (overridesError) throw new Error("Não foi possível verificar as exceções de disponibilidade.");
    const overrideByDate = new Map((dateOverrides ?? []).map((row: any) => [row.available_date, row]));
    for (const appointment of futureAppointments ?? []) {
      const localStart = new Date(appointment.starts_at);
      const localEnd = new Date(appointment.ends_at);
      const date = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(localStart);
      const startTime = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(localStart);
      const endTime = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(localEnd);
      const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
      const override: any = overrideByDate.get(date);
      const allowed = override
        ? (override.is_available ? normalizeWorkingPeriods(override.intervals ?? []) : [])
        : normalizeWorkingPeriods(data.days.find((day) => day.day_of_week === weekday)?.intervals ?? []);
      if (!allowed.some((period: any) => period.start_time <= startTime && period.end_time >= endTime)) {
        throw new Error("Não é possível reduzir este expediente: há agendamentos futuros que precisam continuar dentro do horário de trabalho. Preserve os horários desses atendimentos.");
      }
    }

    const { data: existing, error: existingError } = await db.from("barber_weekly_hours")
      .select("id,day_of_week,start_time,end_time")
      .eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
      .order("day_of_week").order("start_time");
    if (existingError) throw new Error("Não foi possível ler os horários atuais.");

    const current = (existing ?? []) as Array<{id:string;day_of_week:number;start_time:string;end_time:string}>;
    const retained = new Set<string>();
    for (const day of data.days) {
      const oldDay = current.filter((row) => row.day_of_week === day.day_of_week);
      const desired = [...day.intervals].sort((a,b) => a.start_time.localeCompare(b.start_time));
      for (let index = 0; index < Math.min(oldDay.length, desired.length); index += 1) {
        const oldRow = oldDay[index]!;
        const next = desired[index]!;
        retained.add(oldRow.id);
        if (oldRow.start_time.slice(0,5) !== next.start_time || oldRow.end_time.slice(0,5) !== next.end_time) {
          const { error } = await db.from("barber_weekly_hours").update({
            start_time: next.start_time, end_time: next.end_time,
          }).eq("id", oldRow.id).eq("barbershop_id", shopId).eq("barber_id", data.barber_id);
          if (error) throw new Error("Não foi possível atualizar um dos expedientes. Recarregue a página e confira os horários.");
        }
      }
      const additions = desired.slice(oldDay.length).map((interval) => ({
        barber_id: data.barber_id, barbershop_id: shopId, day_of_week: day.day_of_week,
        start_time: interval.start_time, end_time: interval.end_time,
      }));
      if (additions.length) {
        const { error } = await db.from("barber_weekly_hours").insert(additions);
        if (error) throw new Error("Não foi possível adicionar um expediente. Confira se os horários não se sobrepõem.");
      }
    }
    const obsolete = current.filter((row) => !retained.has(row.id)).map((row) => row.id);
    if (obsolete.length) {
      const { error } = await db.from("barber_weekly_hours").delete()
        .eq("barbershop_id", shopId).eq("barber_id", data.barber_id).in("id", obsolete);
      if (error) throw new Error("Os horários foram atualizados, mas não foi possível remover todos os períodos antigos. Recarregue e confira.");
    }
    return { saved: true };
  });

export const getBarberTimeBlockConflicts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => blockSchema.parse(i))
  .handler(async ({ data, context }) => {
    if (data.end_date < data.date) throw new Error("A data final precisa ser igual ou posterior à inicial.");
    if (!data.all_day && data.end_date !== data.date) throw new Error("Para bloquear vários dias, selecione a opção de dia inteiro.");
    if (!data.all_day && data.start_time >= data.end_time) throw new Error("O horário final precisa ser posterior ao inicial.");
    const { id: shopId, timezone } = await ownerShop(context);
    const db = context.supabase as any;
    const { data: barber, error: barberError } = await db.from("barbers")
      .select("id").eq("id", data.barber_id).eq("barbershop_id", shopId).maybeSingle();
    if (barberError || !barber) throw new Error("Barbeiro não encontrado nesta barbearia.");
    const starts = spInstant(data.date, data.all_day ? "00:00" : data.start_time, timezone);
    const ends = spInstant(data.all_day ? nextDate(data.end_date) : data.date, data.all_day ? "00:00" : data.end_time, timezone);
    const { data: appointments, error } = await db.from("appointments")
      .select("id,starts_at,ends_at,status,customer:customers!appointments_customer_id_fkey(name),service:services!appointments_service_id_fkey(name)")
      .eq("barbershop_id", shopId).eq("barber_id", data.barber_id).neq("status", "cancelado")
      .lt("starts_at", ends).gt("ends_at", starts).order("starts_at");
    if (error) throw new Error("Não foi possível verificar os agendamentos existentes.");
    return (appointments ?? []).filter((appointment: any) =>
      overlaps(starts, ends, appointment.starts_at, appointment.ends_at)
    ).map((appointment: any) => ({
      id: appointment.id,
      starts_at: appointment.starts_at,
      ends_at: appointment.ends_at,
      customer_name: appointment.customer?.name ?? "Cliente sem nome",
      service_name: appointment.service?.name ?? "Serviço não informado",
    }));
  });

export const createBarberTimeBlock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => blockSchema.parse(i)).handler(async ({ data, context }) => {
  if (data.end_date < data.date) throw new Error("A data final precisa ser igual ou posterior à inicial.");
  if (!data.all_day && data.end_date !== data.date) throw new Error("Para bloquear vários dias, selecione a opção de dia inteiro.");
  if (!data.all_day && data.start_time >= data.end_time) throw new Error("O horário final precisa ser posterior ao inicial.");
  const { id: shopId, timezone } = await ownerShop(context);
  const db = context.supabase as any;
  const { data: barber } = await db.from("barbers").select("id").eq("id", data.barber_id).eq("barbershop_id", shopId).maybeSingle();
  if (!barber) throw new Error("Barbeiro não encontrado nesta barbearia.");
  const starts = spInstant(data.date, data.all_day ? "00:00" : data.start_time, timezone);
  const ends = spInstant(data.all_day ? nextDate(data.end_date) : data.date, data.all_day ? "00:00" : data.end_time, timezone);
  const { data: appointments, error } = await db.from("appointments").select("starts_at,ends_at,status").eq("barbershop_id", shopId).eq("barber_id", data.barber_id).neq("status", "cancelado").lt("starts_at", ends).gt("ends_at", starts);
  if (error) throw new Error("Não foi possível verificar os agendamentos existentes.");
  if ((appointments ?? []).some((a: any) => overlaps(starts, ends, a.starts_at, a.ends_at ?? a.starts_at))) throw new Error("Já existe agendamento neste intervalo. Remaneje ou cancele o atendimento antes de bloquear esse horário.");
  const { data: existing, error: blockError } = await db.from("barber_time_blocks").select("starts_at,ends_at").eq("barbershop_id", shopId).eq("barber_id", data.barber_id).lt("starts_at", ends).gt("ends_at", starts);
  if (blockError) throw new Error("Não foi possível validar os bloqueios existentes.");
  if ((existing ?? []).some((x: any) => overlaps(starts, ends, x.starts_at, x.ends_at))) throw new Error("Este bloqueio se sobrepõe a outro já cadastrado.");
  const result = await db.from("barber_time_blocks").insert({ barber_id: data.barber_id, barbershop_id: shopId, starts_at: starts, ends_at: ends, reason: data.reason || null }).select("id").single();
  if (result.error) throw new Error("Não foi possível salvar o bloqueio.");
  return result.data;
});

export const deleteBarberTimeBlock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => idSchema.parse(i)).handler(async ({ data, context }) => {
  const { id: shopId } = await ownerShop(context);
  const r = await (context.supabase as any).from("barber_time_blocks").delete().eq("id", data.id).eq("barbershop_id", shopId).select("id").single();
  if (r.error) throw new Error("Não foi possível remover o bloqueio.");
  return r.data;
});


const dailySchema = z.object({
  barber_id: z.string().uuid(),
  available_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  is_available: z.boolean(),
  intervals: z.array(intervalSchema).max(12),
});

export const saveBarberDailyAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => dailySchema.parse(i))
  .handler(async ({ data, context }) => {
    const { id: shopId, timezone } = await ownerShop(context);
    const db = context.supabase as any;
    const { data: barber, error: barberError } = await db.from("barbers")
      .select("id").eq("id", data.barber_id).eq("barbershop_id", shopId).maybeSingle();
    if (barberError || !barber) throw new Error("Profissional não encontrado nesta barbearia.");

    const periods = [...data.intervals].sort((a, b) => a.start_time.localeCompare(b.start_time));
    const effectivePeriods = normalizeWorkingPeriods(periods);
    if (data.is_available && effectivePeriods.some((period) => period.start_time >= period.end_time)) {
      throw new Error("Este turno é curto demais para formar um intervalo de 5 minutos após o ajuste automático.");
    }
    if (data.is_available && periods.length === 0) throw new Error("Adicione pelo menos um turno para liberar este dia.");
    for (let index = 0; index < periods.length; index += 1) {
      const period = periods[index]!;
      if (period.start_time >= period.end_time) throw new Error("O fim de cada turno precisa ser posterior ao início.");
      if (index > 0 && periods[index - 1]!.end_time > period.start_time) throw new Error("Os turnos não podem se sobrepor.");
    }
    if (!data.is_available && periods.length) throw new Error("Um dia de folga não pode conter turnos.");

    const starts = spInstant(data.available_date, "00:00", timezone);
    const ends = spInstant(nextDate(data.available_date), "00:00", timezone);
    const { data: appointments, error: appointmentsError } = await db.from("appointments")
      .select("starts_at,ends_at").eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
      .neq("status", "cancelado").gte("starts_at", starts).lt("starts_at", ends);
    if (appointmentsError) throw new Error("Não foi possível proteger os agendamentos existentes.");
    for (const appointment of appointments ?? []) {
      const start = new Date(appointment.starts_at);
      const end = new Date(appointment.ends_at);
      const time = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(start);
      const endTime = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(end.getTime() + 5 * 60_000));
      if (!data.is_available || !effectivePeriods.some((period) => period.start_time <= time && period.end_time >= endTime)) {
        throw new Error("Este dia possui agendamentos futuros. Preserve o horário de cada atendimento e os 5 minutos de intervalo antes de alterar a disponibilidade.");
      }
    }

    const { error } = await db.from("barber_daily_availability").upsert({
      barber_id: data.barber_id,
      barbershop_id: shopId,
      available_date: data.available_date,
      is_available: data.is_available,
      intervals: periods,
      updated_at: new Date().toISOString(),
    }, { onConflict: "barber_id,available_date" });
    if (error) throw new Error("Não foi possível salvar a disponibilidade deste dia.");
    return { saved: true };
  });


export const resetBarberDailyAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    barber_id: z.string().uuid(),
    available_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { id: shopId, timezone } = await ownerShop(context);
    const db = context.supabase as any;
    const { data: barber, error: barberError } = await db.from("barbers")
      .select("id").eq("id", data.barber_id).eq("barbershop_id", shopId).maybeSingle();
    if (barberError || !barber) throw new Error("Profissional não encontrado nesta barbearia.");
    const starts = instant(data.available_date, "00:00", timezone);
    const ends = instant(nextDate(data.available_date), "00:00", timezone);
    const { data: appointments, error: appointmentsError } = await db.from("appointments")
      .select("id").eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
      .neq("status", "cancelado").lt("starts_at", ends).gt("ends_at", starts).limit(1);
    if (appointmentsError) throw new Error("Não foi possível verificar os agendamentos existentes.");
    if ((appointments ?? []).length > 0) throw new Error("Este dia possui agendamentos. Para preservar seus clientes, não é possível desfazer a configuração enquanto houver atendimentos marcados.");
    const { data: dailyRow, error: dailyReadError } = await db.from("barber_daily_availability")
      .select("id,barber_id,barbershop_id,available_date,is_available,intervals,updated_at")
      .eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
      .eq("available_date", data.available_date).maybeSingle();
    if (dailyReadError) throw new Error("Não foi possível localizar a configuração deste dia.");

    const { data: overlappingBlocks, error: blocksError } = await db.from("barber_time_blocks")
      .select("id,barber_id,barbershop_id,starts_at,ends_at,reason")
      .eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
      .lt("starts_at", ends).gt("ends_at", starts);
    if (blocksError) throw new Error("Não foi possível consultar os bloqueios deste dia.");

    const originalBlocks = overlappingBlocks ?? [];
    const replacements = originalBlocks.flatMap((block: any) => {
      const segments: Array<{ barber_id: string; barbershop_id: string; starts_at: string; ends_at: string; reason: string | null }> = [];
      if (new Date(block.starts_at).getTime() < new Date(starts).getTime()) {
        segments.push({
          barber_id: block.barber_id, barbershop_id: block.barbershop_id,
          starts_at: block.starts_at, ends_at: starts, reason: block.reason,
        });
      }
      if (new Date(block.ends_at).getTime() > new Date(ends).getTime()) {
        segments.push({
          barber_id: block.barber_id, barbershop_id: block.barbershop_id,
          starts_at: ends, ends_at: block.ends_at, reason: block.reason,
        });
      }
      return segments;
    });

    let insertedBlockIds: string[] = [];
    if (replacements.length) {
      const { data: inserted, error: insertError } = await db.from("barber_time_blocks")
        .insert(replacements).select("id");
      if (insertError) throw new Error("Não foi possível preservar os trechos dos bloqueios fora deste dia.");
      insertedBlockIds = (inserted ?? []).map((row: { id: string }) => row.id);
    }

    const originalBlockIds = originalBlocks.map((block: { id: string }) => block.id);
    if (originalBlockIds.length) {
      const { error: deleteBlocksError } = await db.from("barber_time_blocks").delete()
        .eq("barbershop_id", shopId).eq("barber_id", data.barber_id).in("id", originalBlockIds);
      if (deleteBlocksError) {
        if (insertedBlockIds.length) {
          await db.from("barber_time_blocks").delete().eq("barbershop_id", shopId).in("id", insertedBlockIds);
        }
        throw new Error("Não foi possível atualizar os bloqueios deste dia. Nenhum bloqueio original foi removido.");
      }
    }

    if (dailyRow) {
      const { data: removed, error: resetError } = await db.from("barber_daily_availability").delete()
        .eq("barbershop_id", shopId).eq("barber_id", data.barber_id)
        .eq("available_date", data.available_date).select("id").maybeSingle();
      if (resetError || !removed) {
        let rollbackFailed = false;
        if (originalBlocks.length) {
          const { error: restoreError } = await db.from("barber_time_blocks").insert(originalBlocks);
          rollbackFailed = Boolean(restoreError);
        }
        if (insertedBlockIds.length) {
          const { error: cleanupError } = await db.from("barber_time_blocks").delete()
            .eq("barbershop_id", shopId).in("id", insertedBlockIds);
          rollbackFailed = rollbackFailed || Boolean(cleanupError);
        }
        if (rollbackFailed) throw new Error("Não foi possível concluir a operação e a restauração automática dos bloqueios também falhou. Atualize o calendário e confira os bloqueios.");
        throw new Error("Não foi possível desfazer a configuração deste dia. Os bloqueios originais foram preservados.");
      }
    }
    return { reset: true, removedBlocks: originalBlockIds.length };
  });
