import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { barberSchema, serviceSchema, deleteCatalogSchema } from "./catalog-schema";

async function ownerShop(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase.from("barbershops").select("id").eq("owner_user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível carregar sua barbearia.");
  return data?.id ?? null;
}

export const getCatalog = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const shopId = await ownerShop(context.supabase, context.userId);
  if (!shopId) return { shopId: null, services: [], barbers: [] };
  const [services, barbers] = await Promise.all([
    context.supabase.from("services").select("*").eq("barbershop_id", shopId).order("name"),
    context.supabase.from("barbers").select("id,name,specialty,phone,photo_url,active,barbershop_id,created_at,updated_at").eq("barbershop_id", shopId).order("name"),
  ]);
  if (services.error || barbers.error) throw new Error("Não foi possível carregar os cadastros. Tente novamente.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const barberIds = (barbers.data ?? []).map((barber) => barber.id);
  const links = barberIds.length
    ? await admin.schema("private").from("barber_agenda_links").select("barber_id,token").in("barber_id", barberIds)
    : { data: [], error: null };
  if (links.error) throw new Error("Não foi possível carregar os links privados da agenda.");
  const tokenByBarber = new Map((links.data ?? []).map((link: { barber_id: string; token: string }) => [link.barber_id, link.token]));
  return {
    shopId,
    services: services.data,
    barbers: (barbers.data ?? []).map((barber) => ({ ...barber, agenda_token: tokenByBarber.get(barber.id) ?? "" })),
  };
});

export const saveService = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => serviceSchema.parse(input)).handler(async ({ data, context }) => {
  const shopId = await ownerShop(context.supabase, context.userId);
  if (!shopId) throw new Error("Cadastre sua barbearia antes de adicionar serviços.");
  const { id, ...values } = data;
  const query = id
    ? context.supabase.from("services").update(values).eq("id", id).eq("barbershop_id", shopId)
    : context.supabase.from("services").insert({ ...values, barbershop_id: shopId });
  const result = await query.select().single();
  if (result.error) throw new Error("Não foi possível salvar o serviço. Tente novamente.");
  return result.data;
});

export const saveBarber = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => barberSchema.parse(input)).handler(async ({ data, context }) => {
  const shopId = await ownerShop(context.supabase, context.userId);
  if (!shopId) throw new Error("Cadastre sua barbearia antes de adicionar profissionais.");
  const { id, ...values } = data;
  const query = id
    ? context.supabase.from("barbers").update(values).eq("id", id).eq("barbershop_id", shopId)
    : context.supabase.from("barbers").insert({ ...values, barbershop_id: shopId });
  const result = await query.select().single();
  if (result.error) throw new Error("Não foi possível salvar o barbeiro. Tente novamente.");

  if (!id) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: linkError } = await (supabaseAdmin as any).schema("private").from("barber_agenda_links").insert({ barber_id: result.data.id });
    if (linkError) {
      await context.supabase.from("barbers").delete().eq("id", result.data.id).eq("barbershop_id", shopId);
      throw new Error("Não foi possível criar o link privado da agenda. O cadastro não foi concluído.");
    }
  }
  return result.data;
});

export const rotateBarberAgendaToken = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i)).handler(async ({ data, context }) => {
 const shopId = await ownerShop(context.supabase, context.userId);
 if (!shopId) throw new Error("Barbearia não encontrada.");
 const { data: barber, error: barberError } = await context.supabase.from("barbers").select("id").eq("id", data.id).eq("barbershop_id", shopId).maybeSingle();
 if (barberError || !barber) throw new Error("Barbeiro não encontrado.");
 const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
 const privateLinks = (supabaseAdmin as any).schema("private").from("barber_agenda_links");
 const { data: row, error } = await privateLinks.update({ token: crypto.randomUUID() }).eq("barber_id", data.id).select("token").maybeSingle();
 if (error) throw new Error("Não foi possível renovar o link.");
 if (row?.token) return row.token;
 const { data: created, error: createError } = await privateLinks.insert({ barber_id: data.id }).select("token").single();
 if (createError || !created) throw new Error("Não foi possível renovar o link.");
 return created.token;
});

function localMidnightUtc(date: string, timezone: string) {
 const target = new Date(date + "T00:00:00Z");
 let guess = target;
 for (let i = 0; i < 2; i++) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(guess);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const represented = Date.UTC(Number(values['year']), Number(values['month']) - 1, Number(values['day']), Number(values['hour']), Number(values['minute']), Number(values['second']));
  guess = new Date(target.getTime() - (represented - guess.getTime()));
 }
 return guess.toISOString();
}

export const getPublicBarberAgenda = createServerFn({ method: "GET" }).inputValidator((i: unknown) => z.object({ token: z.string().uuid(), month: z.string().regex(/^[0-9]{4}-[0-9]{2}$/) }).parse(i)).handler(async ({ data }) => {
 const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
 const admin = supabaseAdmin as any;
 const { data: link, error: linkError } = await admin.schema("private").from("barber_agenda_links").select("barber_id").eq("token", data.token).maybeSingle();
 if (linkError || !link) throw new Error("Link indisponível. Solicite um novo link ao proprietário.");
 const { data: barber, error: be } = await supabaseAdmin.from("barbers").select("id,name,barbershop_id,barbershops!inner(timezone,is_active)").eq("id", link.barber_id).eq("active", true).eq("barbershops.is_active", true).maybeSingle();
 if (be || !barber) throw new Error("Link indisponível. Solicite um novo link ao proprietário.");
 const timezone = (barber.barbershops as { timezone?: string; is_active?: boolean } | null)?.timezone || "America/Sao_Paulo";
 const [yearValue, monthValue] = data.month.split("-").map(Number);
 const year = yearValue ?? 0;
 const month = monthValue ?? 0;
 const startDate = data.month + "-01";
 const nextMonth = month === 12 ? String(year + 1) + "-01-01" : String(year) + "-" + String(month + 1).padStart(2, "0") + "-01";
 const from = localMidnightUtc(startDate, timezone);
 const to = localMidnightUtc(nextMonth, timezone);
 const { data: appointments, error } = await supabaseAdmin.from("appointments").select("id,starts_at,ends_at,status,price,customers!appointments_customer_id_fkey(name),services!appointments_service_id_fkey(name)").eq("barbershop_id", barber.barbershop_id).eq("barber_id", barber.id).gte("starts_at", from).lt("starts_at", to).neq("status","cancelado").order("starts_at");
 if (error) throw new Error("Não foi possível carregar a agenda."); return { barberName: barber.name, timezone, appointments: appointments ?? [] };
});

export const deleteCatalogItem = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => deleteCatalogSchema.parse(input)).handler(async ({ data, context }) => {
  const shopId = await ownerShop(context.supabase, context.userId);
  if (!shopId) throw new Error("Barbearia não encontrada.");
  const result = await context.supabase.from(data.kind).delete().eq("id", data.id).eq("barbershop_id", shopId).select("id").single();
  if (result.error) throw new Error("Não foi possível excluir o cadastro. Tente novamente.");
  return result.data;
});
