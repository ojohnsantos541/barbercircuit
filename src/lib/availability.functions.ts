import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { spInstant } from "./sp-time";
import { fetchAllRows } from "./paginated-query";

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

type TimeBlock = { id: string; barber_id: string; starts_at: string; ends_at: string; reason: string | null };
type BarberOption = { id: string; name: string; active: boolean };
type PageResult<T> = { data: T[] | null; error: { message: string } | null };

async function ownerShop(ctx: any) {
  const { data, error } = await ctx.supabase.from("barbershops").select("id").eq("owner_user_id", ctx.userId).maybeSingle();
  if (error || !data) throw new Error("Não foi possível identificar sua barbearia.");
  return data.id as string;
}
function instant(date: string, time: string) { return spInstant(date, time); }
function overlaps(a: string, b: string, c: string, d: string) {
  return new Date(a).getTime() < new Date(d).getTime() && new Date(c).getTime() < new Date(b).getTime();
}
function nextDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + 1)).toISOString().slice(0, 10);
}

export const getBarberAvailability = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const shopId = await ownerShop(context);
  const db = context.supabase as any;
  const now = new Date().toISOString();
  const [blocks, barbersResult] = await Promise.all([
    fetchAllRows<TimeBlock>((pageFrom, pageTo) => db.from("barber_time_blocks")
      .select("id,barber_id,starts_at,ends_at,reason")
      .eq("barbershop_id", shopId).gt("ends_at", now)
      .order("starts_at").order("id").range(pageFrom, pageTo) as PromiseLike<PageResult<TimeBlock>>),
    db.from("barbers").select("id,name,active").eq("barbershop_id", shopId).order("name"),
  ]);
  if (barbersResult.error) throw new Error("Não foi possível carregar os profissionais.");
  const barbers: BarberOption[] = (barbersResult.data ?? []).map((b: BarberOption) => ({
    id: b.id, name: b.name, active: b.active,
  }));
  return { blocks, barbers };
});

export const createBarberTimeBlock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => blockSchema.parse(i)).handler(async ({ data, context }) => {
  if (data.end_date < data.date) throw new Error("A data final precisa ser igual ou posterior à inicial.");
  if (!data.all_day && data.end_date !== data.date) throw new Error("Para bloquear vários dias, selecione a opção de dia inteiro.");
  if (!data.all_day && data.start_time >= data.end_time) throw new Error("O horário final precisa ser posterior ao inicial.");
  const shopId = await ownerShop(context);
  const db = context.supabase as any;
  const { data: barber } = await db.from("barbers").select("id").eq("id", data.barber_id).eq("barbershop_id", shopId).maybeSingle();
  if (!barber) throw new Error("Barbeiro não encontrado nesta barbearia.");
  const starts = instant(data.date, data.all_day ? "00:00" : data.start_time);
  const ends = instant(data.all_day ? nextDate(data.end_date) : data.date, data.all_day ? "00:00" : data.end_time);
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
  const shopId = await ownerShop(context);
  const r = await (context.supabase as any).from("barber_time_blocks").delete().eq("id", data.id).eq("barbershop_id", shopId).select("id").single();
  if (r.error) throw new Error("Não foi possível remover o bloqueio.");
  return r.data;
});
