import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, History, Loader2, MessageCircle, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { catalogQuery } from "@/lib/catalog-query";
import { customersQuery } from "@/lib/customers-query";
import { createAppointment, deleteAppointment, getAppointments, getAppointmentHistory, setAppointmentStatus, updateAppointment } from "@/lib/appointments.functions";
import { getBarberAvailability } from "@/lib/availability.functions";
import { getDailyBarberAvailability } from "@/lib/daily-availability.functions";
import { STATUSES } from "@/lib/appointment-schema";
import { spInstant, spParts } from "@/lib/sp-time";
import { brl } from "@/lib/format";
import { fitsShiftWithBuffer, hasRequiredAppointmentGap } from "@/lib/working-shifts";

const msg = (e: unknown) => (e instanceof Error ? e.message : "Tente novamente.");
const sel = "flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";
export const STATUS_LABEL: Record<string, string> = { confirmado: "Confirmado", em_andamento: "Em andamento", concluido: "Concluído", cancelado: "Cancelado" };
export type Appt = { id: string; customer_id?: string | null; service_id?: string | null; starts_at: string; ends_at: string | null; status: string; price: number; notes: string | null; barber_id: string | null; customers: { name: string; phone?: string | null } | null; services: { name: string } | null };

function useRefresh() {
  const qc = useQueryClient();
  return async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["owner-appointments"] }),
      qc.invalidateQueries({ queryKey: ["owner-dashboard"] }),
      qc.invalidateQueries({ queryKey: ["owner-financial"] }),
      qc.invalidateQueries({ queryKey: ["owner-appointment-history"] }),
      qc.invalidateQueries({ queryKey: ["appointment-history"] }),
    ]);
  };
}

function whatsappHref(phone: string | null | undefined, message: string) {
  const digits = (phone ?? "").replace(/\\D/g, "");
  if (digits.length < 10 || digits.length > 13) return null;
  const international = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${international}?text=${encodeURIComponent(message)}`;
}

export function NewAppointmentDialog({ trigger, date, appointment, timezone }: { trigger: ReactNode; date: string; appointment?: Appt; timezone?: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ customer_id: appointment?.customer_id ?? "", service_id: appointment?.service_id ?? "", barber_id: appointment?.barber_id ?? "", date: appointment ? spParts(appointment.starts_at, timezone).date : date, time: appointment ? spParts(appointment.starts_at, timezone).time : "", notes: appointment?.notes ?? "" });
  const cat = useQuery({ ...catalogQuery, enabled: open });
  const shopTimezone = cat.data?.timezone || timezone || "America/Sao_Paulo";
  const cus = useQuery({ ...customersQuery, enabled: open });
  const availability = useQuery({ queryKey: ["barber-availability"], queryFn: () => getBarberAvailability(), enabled: open });
  const services = (cat.data?.services ?? []).filter((s) => s.active);
  const barbers = (cat.data?.barbers ?? []).filter((b) => b.active);
  const selectedService = services.find((s) => s.id === f.service_id);
  const dayAppointments = useQuery({
    queryKey: ["appointment-slot-check", f.barber_id, f.date, shopTimezone],
    queryFn: () => {
      const next = new Date(f.date + "T12:00:00Z");
      next.setUTCDate(next.getUTCDate() + 1);
      return getAppointments({ data: { from: spInstant(f.date, "00:00", shopTimezone), to: spInstant(next.toISOString().slice(0, 10), "00:00", shopTimezone) } });
    },
    enabled: open && Boolean(f.barber_id && f.date),
  });
  const dailyAvailability = useQuery({
    queryKey: ["daily-availability-check", f.barber_id, f.date],
    queryFn: () => getDailyBarberAvailability({ data: { barber_id: f.barber_id, from: f.date, to: f.date } }),
    enabled: open && Boolean(f.barber_id && f.date),
  });
  const refresh = useRefresh(); const create = useServerFn(createAppointment); const update = useServerFn(updateAppointment);
  const m = useMutation({ mutationFn: (args: { data: typeof f }) => appointment ? update({ data: { ...args.data, id: appointment.id } }) : create(args), onSuccess: async () => { await refresh(); toast.success(appointment ? "Agendamento atualizado." : "Agendamento criado."); setOpen(false); }, onError: (e) => toast.error(msg(e)) });
  const duration = Number(selectedService?.duration_minutes ?? 0);
  const overlaps = (a: string, b: string, c: string, d: string) => new Date(a).getTime() < new Date(d).getTime() && new Date(c).getTime() < new Date(b).getTime();
  const appointments = ((dayAppointments.data ?? []) as { id: string; barber_id: string | null; status: string; starts_at: string; ends_at: string | null }[]).filter((a) => a.barber_id === f.barber_id && a.id !== appointment?.id && a.status !== "cancelado");
  const blocks = ((dailyAvailability.data?.blocks ?? availability.data?.blocks ?? []) as { barber_id?: string; starts_at: string; ends_at: string }[]).filter((b) => !b.barber_id || b.barber_id === f.barber_id);
  const override = (dailyAvailability.data?.daily ?? []).find((row: { available_date: string; is_available: boolean; intervals?: { start_time: string; end_time: string }[] }) => row.available_date === f.date);
  const periods: {start_time:string;end_time:string}[] = override?.is_available
    ? override.intervals ?? []
    : [];
  const availableTimes: string[] = [];
  if (f.barber_id && f.date && duration > 0 && !availability.isError && !dailyAvailability.isError && !dayAppointments.isError) {
    for (let minute = 0; minute + duration + 5 <= 24 * 60; minute += 5) {
      const time = String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
      const starts = spInstant(f.date, time, shopTimezone);
      const ends = new Date(new Date(starts).getTime() + duration * 60000).toISOString();
      const bufferedEnds = new Date(new Date(ends).getTime() + 5 * 60000).toISOString();
      const fits = fitsShiftWithBuffer(time, duration, periods);
      if (!fits || new Date(starts).getTime() <= Date.now()) continue;
      if (hasRequiredAppointmentGap(new Date(starts).getTime(), new Date(ends).getTime(), appointments)) continue;
      if (blocks.some((b) => overlaps(starts, bufferedEnds, b.starts_at, b.ends_at))) continue;
      availableTimes.push(time);
    }
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const value = e.target.value;
    setF((previous) => ({ ...previous, [k]: value, ...(k === "barber_id" || k === "date" || k === "service_id" ? { time: "" } : {}) }));
  };
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.customer_id || !f.service_id || !f.barber_id) { toast.error("Escolha cliente, serviço e barbeiro."); return; }
    if (!availableTimes.includes(f.time)) { toast.error("Escolha um horário disponível."); return; }
    m.mutate({ data: f });
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) setF(appointment ? { customer_id: appointment.customer_id ?? "", service_id: appointment.service_id ?? "", barber_id: appointment.barber_id ?? "", date: spParts(appointment.starts_at, shopTimezone).date, time: spParts(appointment.starts_at, shopTimezone).time, notes: appointment.notes ?? "" } : { customer_id: "", service_id: "", barber_id: "", date, time: "", notes: "" }); setOpen(o); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent><form onSubmit={submit} className="space-y-4">
        <DialogHeader><DialogTitle>{appointment ? "Editar agendamento" : "Novo agendamento"}</DialogTitle><DialogDescription>Horários calculados a cada 5 minutos conforme o turno, a duração do serviço e o intervalo obrigatório entre atendimentos. Horário local da barbearia.</DialogDescription></DialogHeader>
        {(cus.data?.length === 0 || (cat.data && (services.length === 0 || barbers.length === 0))) && <p className="rounded-lg bg-secondary p-3 text-sm text-muted-foreground">Cadastre ao menos um cliente, um serviço ativo e um barbeiro ativo antes de agendar.</p>}
        <div className="space-y-1.5"><Label>Cliente</Label><select className={sel} value={f.customer_id} onChange={set("customer_id")}><option value="">Selecione</option>{(cus.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Serviço</Label><select className={sel} value={f.service_id} onChange={set("service_id")}><option value="">Selecione</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name} · {brl(Number(s.price))}</option>)}</select></div>
          <div className="space-y-1.5"><Label>Barbeiro</Label><select className={sel} value={f.barber_id} onChange={set("barber_id")}><option value="">Selecione</option>{barbers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>Data</Label><Input type="date" min={spParts(new Date().toISOString(), shopTimezone).date} value={f.date} onChange={set("date")} /></div>
          <div className="space-y-1.5"><Label>Horário</Label><select className={sel} value={f.time} onChange={set("time")} disabled={!f.barber_id || !f.service_id || availability.isLoading || dailyAvailability.isLoading || dayAppointments.isLoading || availability.isError || dailyAvailability.isError || dayAppointments.isError || availableTimes.length === 0}>
            <option value="">{!f.barber_id || !f.service_id ? "Selecione serviço e barbeiro" : availability.isLoading || dailyAvailability.isLoading || dayAppointments.isLoading ? "Carregando horários..." : availableTimes.length ? "Selecione um horário" : "Sem horários disponíveis"}</option>
            {availableTimes.map((time) => <option key={time} value={time}>{time}</option>)}
          </select></div>
        </div>
        {f.barber_id && f.date && selectedService && !availability.isLoading && !dayAppointments.isLoading && availableTimes.length === 0 && <p className="rounded-lg bg-secondary p-3 text-sm text-muted-foreground">Não há horários livres para este serviço nesta data. Horários ocupados ou bloqueados foram ocultados.</p>}
        {(availability.isError || dailyAvailability.isError) && <p role="alert" className="text-sm text-destructive">Não foi possível carregar a disponibilidade. Tente novamente.</p>}
        {dayAppointments.isError && <p role="alert" className="text-sm text-destructive">Não foi possível verificar os horários ocupados. Tente novamente.</p>}
        <div className="space-y-1.5"><Label>Observações</Label><Textarea value={f.notes} onChange={set("notes")} /></div>
        <DialogFooter><Button type="submit" disabled={m.isPending || availability.isLoading || dailyAvailability.isLoading || dayAppointments.isLoading || availability.isError || dailyAvailability.isError || dayAppointments.isError || !availableTimes.includes(f.time)}>{m.isPending && <Loader2 className="animate-spin" />}{appointment ? "Salvar alterações" : "Agendar"}</Button></DialogFooter>
      </form></DialogContent>
    </Dialog>
  );
}

export function AppointmentDetails({ a, barberName, trigger, timezone = "America/Sao_Paulo" }: { a: Appt; barberName: string; trigger: ReactNode; timezone?: string }) {
  const [open, setOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const loadHistory = useServerFn(getAppointmentHistory);
  const historyQuery = useQuery({
    queryKey: ["appointment-history", a.id],
    queryFn: () => loadHistory({ data: { id: a.id } }),
    enabled: open,
  });
  const historyLabels: Record<string, string> = {
    created: "Agendamento criado", updated: "Agendamento editado",
    cancelled: "Agendamento cancelado", deleted: "Agendamento excluído",
    completed: "Atendimento concluído",
  };
  const refresh = useRefresh(); const setStatus = useServerFn(setAppointmentStatus); const del = useServerFn(deleteAppointment);
  const st = useMutation({ mutationFn: setStatus, onSuccess: async () => { await refresh(); toast.success("Status atualizado."); }, onError: (e) => toast.error(msg(e)) });
  const rm = useMutation({ mutationFn: del, onSuccess: async () => { setDeleteConfirmOpen(false); setOpen(false); await refresh(); toast.success("Agendamento excluído."); }, onError: (e) => toast.error(msg(e)) });
  const s = spParts(a.starts_at, timezone); const e = a.ends_at ? spParts(a.ends_at, timezone).time : "";
  const dateLabel = s.date.split("-").reverse().join("/");
  const customerName = a.customers?.name ?? "Cliente";
  const serviceName = a.services?.name ?? "seu serviço";
  const confirmationText = `Olá, ${customerName}! Seu agendamento está confirmado para ${dateLabel} às ${s.time}. Serviço: ${serviceName}. Profissional: ${barberName}. Valor: ${brl(Number(a.price))}. Será um prazer receber você!`;
  const reminderText = `Olá, ${customerName}! Este é um lembrete do seu atendimento em ${dateLabel}, às ${s.time}, com ${barberName}. Serviço: ${serviceName}. Esperamos por você!`;
  const confirmationHref = whatsappHref(a.customers?.phone, confirmationText);
  const reminderHref = whatsappHref(a.customers?.phone, reminderText);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{a.customers?.name ?? "Cliente removido"}</DialogTitle><DialogDescription>{a.services?.name ?? "Serviço removido"} · {barberName} · {dateLabel} {s.time}{e && `–${e}`} · {brl(Number(a.price))}</DialogDescription></DialogHeader>
        {a.notes && <p className="rounded-lg bg-secondary p-3 text-sm">{a.notes}</p>}
        <section className="rounded-lg border p-3">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4" />Histórico deste agendamento</div>
          {historyQuery.isLoading && <p className="text-xs text-muted-foreground">Carregando histórico...</p>}
          {historyQuery.isError && <p role="alert" className="text-xs text-destructive">Não foi possível carregar o histórico.</p>}
          {!historyQuery.isLoading && !historyQuery.isError && historyQuery.data?.length === 0 && <p className="text-xs text-muted-foreground">Nenhum evento registrado.</p>}
          <div className="max-h-56 space-y-3 overflow-y-auto">
            {historyQuery.data?.map((event: { id: string; event_type: string; occurred_at: string; actor_name: string }) => <div key={event.id} className="border-l-2 pl-3">
              <p className="text-xs font-medium">{historyLabels[event.event_type] ?? "Alteração no agendamento"}</p>
              <p className="mt-1 text-xs text-muted-foreground">{new Date(event.occurred_at).toLocaleString("pt-BR", { timeZone: timezone })} · {event.actor_name}</p>
            </div>)}
          </div>
        </section>
        <div className="rounded-lg border p-3">
          <p className="mb-2 text-sm font-medium">WhatsApp do cliente</p>
          {confirmationHref && reminderHref ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <a href={confirmationHref} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"><MessageCircle className="h-4 w-4" />Enviar confirmação</a>
              <a href={reminderHref} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-accent"><MessageCircle className="h-4 w-4" />Enviar lembrete</a>
            </div>
          ) : <p className="text-xs text-muted-foreground">Cadastre um telefone com DDD no cadastro deste cliente para habilitar as mensagens.</p>}
          <p className="mt-2 text-[11px] text-muted-foreground">O WhatsApp abrirá com a mensagem preenchida. Revise e toque em enviar.</p>
        </div>
        {a.status !== "cancelado" && a.status !== "concluido" && <NewAppointmentDialog date={s.date} appointment={a} timezone={timezone} trigger={<Button variant="outline" className="w-full"><Pencil className="h-4 w-4" />Editar agendamento</Button>} />}
        <div className="grid grid-cols-2 gap-2">{STATUSES.map((x) => <Button key={x} variant={a.status === x ? "default" : "outline"} disabled={st.isPending || (x === "concluido" && a.status !== "concluido" && new Date(a.starts_at).getTime() > Date.now())} onClick={() => st.mutate({ data: { id: a.id, status: x } })}>{STATUS_LABEL[x]}</Button>)}</div>
        <DialogFooter><Button variant="ghost" className="text-destructive" disabled={rm.isPending} onClick={() => setDeleteConfirmOpen(true)}><Trash2 /> Excluir</Button></DialogFooter>
      </DialogContent>
      <AlertDialog open={deleteConfirmOpen} onOpenChange={(nextOpen) => { if (!rm.isPending) setDeleteConfirmOpen(nextOpen); }}>
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-xl">
          <AlertDialogHeader className="items-center text-center sm:items-start sm:text-left">
            <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive"><AlertTriangle className="h-6 w-6" /></div>
            <AlertDialogTitle>Excluir agendamento?</AlertDialogTitle>
            <AlertDialogDescription>Tem certeza de que deseja excluir o agendamento de {customerName}? Essa ação não poderá ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel disabled={rm.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={rm.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => { event.preventDefault(); if (!rm.isPending) rm.mutate({ data: { id: a.id } }); }}
            >
              {rm.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {rm.isPending ? "Excluindo..." : "Excluir agendamento"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
