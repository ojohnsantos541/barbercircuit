import { useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getPublicBarberAgenda } from "@/lib/catalog.functions";
import { brl } from "@/lib/format";

export const Route = createFileRoute("/agenda/$token")({
  head: () => ({ meta: [{ title: "Agenda do profissional — BarberCircuit" }, { name: "description", content: "Consulte os horários e atendimentos do profissional BarberCircuit." }, { property: "og:title", content: "Agenda do profissional — BarberCircuit" }, { property: "og:description", content: "Consulte os horários e atendimentos do profissional BarberCircuit." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Agenda,
});

const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const dateAtNoon = (value: string) => new Date(`${value}T12:00:00Z`);
const timeLabel = (value: string, timezone: string) => fmt(value, { hour: "2-digit", minute: "2-digit" }, timezone);
const iso = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
const monthKey = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

function fmt(value: string, style: Intl.DateTimeFormatOptions, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", { ...style, timeZone: timezone }).format(new Date(value));
}

function dayKey(value: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values['year']}-${values['month']}-${values['day']}`;
}

type PublicAgendaAppointment = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  price: number | string | null;
  customers: { name: string | null } | null;
  services: { name: string | null } | null;
};

function Agenda() {
  const { token } = Route.useParams();
  const qc = useQueryClient();
  const [cursor, setCursor] = useState(() => dateAtNoon(iso(new Date())));
  const [selectedDate, setSelectedDate] = useState(() => iso(new Date()));
  const touchStartX = useRef<number | null>(null);
  const month = monthKey(cursor);
  const queryKey = ["public-barber-agenda", token, month];
  const q = useQuery({
    queryKey,
    queryFn: () => getPublicBarberAgenda({ data: { token, month } }),
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    const channel = supabase.channel(`barber-agenda:${token}`, { config: { private: false } })
      .on("broadcast", { event: "agenda_changed" }, () => void qc.invalidateQueries({ queryKey: ["public-barber-agenda", token] }))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [token, qc]);

  const appointments = q.data?.appointments ?? [];
  const shopTimezone = q.data?.timezone;
  const timezone = shopTimezone || "America/Sao_Paulo";
  useEffect(() => {
    if (!shopTimezone) return;
    const today = dayKey(new Date().toISOString(), shopTimezone);
    const date = dateAtNoon(today);
    setCursor(date);
    setSelectedDate(today);
  }, [shopTimezone]);
  const weekDays = useMemo(() => {
    const selected = dateAtNoon(selectedDate);
    const mondayOffset = (selected.getUTCDay() + 6) % 7;
    const monday = new Date(selected);
    monday.setUTCDate(selected.getUTCDate() - mondayOffset);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday);
      date.setUTCDate(monday.getUTCDate() + index);
      return date;
    });
  }, [selectedDate]);
  const selectedAppointments = appointments
    .filter((appointment: PublicAgendaAppointment) => dayKey(appointment.starts_at, timezone) === selectedDate)
    .sort((a: PublicAgendaAppointment, b: PublicAgendaAppointment) => a.starts_at.localeCompare(b.starts_at));
  const moveDay = (amount: number) => {
    const next = dateAtNoon(selectedDate);
    next.setUTCDate(next.getUTCDate() + amount);
    setSelectedDate(iso(next));
    setCursor(next);
  };
  const goToday = () => {
    const today = dayKey(new Date().toISOString(), timezone);
    const date = dateAtNoon(today);
    setCursor(date);
    setSelectedDate(today);
  };
  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null) return;
    const delta = (event.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
    if (Math.abs(delta) > 45) moveDay(delta < 0 ? 1 : -1);
    touchStartX.current = null;
  };
  const appointmentTone = (appointment: PublicAgendaAppointment) => {
    if (appointment.status === "cancelado") return "border-red-700 bg-red-600 text-white";
    if (appointment.status === "concluido") return "border-emerald-700 bg-emerald-600 text-white";
    if (appointment.status === "em_andamento") return "border-blue-700 bg-blue-600 text-white";
    return "border-l-primary bg-secondary text-foreground";
  };
  const statusLabel = (appointment: PublicAgendaAppointment) => {
    if (appointment.status === "cancelado") return "Cancelado";
    if (appointment.status === "concluido") return "Concluído";
    if (appointment.status === "em_andamento") return "Em andamento";
    
    return "Confirmado";
  };

  if (q.isPending) return <main className="grid min-h-screen place-items-center">Carregando agenda...</main>;
  if (q.isError) return <main className="grid min-h-screen place-items-center p-6"><section className="panel p-8 text-center"><h1 className="text-xl font-semibold">Link indisponível</h1><p className="mt-2 text-sm text-muted-foreground">{q.error.message}</p></section></main>;

  return (
    <main className="min-h-screen px-3 py-5 sm:px-4 sm:py-7">
      <div className="mx-auto max-w-3xl space-y-4 sm:space-y-5">
        <header className="panel p-5 sm:p-6">
          <p className="text-xs uppercase tracking-widest text-primary">BarberCircuit · Agenda exclusiva</p>
          <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">{q.data.barberName}</h1>
          <p className="mt-2 text-sm text-muted-foreground">Somente visualização · Atualização em tempo real</p>
        </header>

        <section className="panel space-y-4 p-3 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => moveDay(-1)} aria-label="Dia anterior" className="grid h-10 w-10 shrink-0 place-items-center rounded-md border hover:bg-accent"><ChevronLeft className="h-5 w-5" /></button>
            <button type="button" onClick={goToday} className="rounded-md border px-4 py-2 text-sm font-semibold hover:bg-accent">Hoje</button>
            <input aria-label="Escolher data" type="date" value={selectedDate} onChange={(event) => { if (event.target.value) { setSelectedDate(event.target.value); setCursor(dateAtNoon(event.target.value)); } }} className="h-10 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm" />
            <button type="button" onClick={() => moveDay(1)} aria-label="Próximo dia" className="grid h-10 w-10 shrink-0 place-items-center rounded-md border hover:bg-accent"><ChevronRight className="h-5 w-5" /></button>
          </div>

          <div className="overflow-hidden" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} aria-label="Deslize para navegar entre os dias">
            <div className="grid grid-cols-7 gap-1">
              {weekDays.map((date) => {
                const key = iso(date);
                const selected = key === selectedDate;
                const dayCount = appointments.filter((appointment: PublicAgendaAppointment) => dayKey(appointment.starts_at, timezone) === key).length;
                return <button key={key} type="button" onClick={() => { setSelectedDate(key); setCursor(date); }} aria-pressed={selected} className={`min-w-0 rounded-xl border px-0.5 py-2 text-center transition-colors ${selected ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-accent"}`}>
                  <span className="block text-[10px]">{WEEKDAYS[(date.getUTCDay() + 6) % 7]}</span>
                  <span className="mt-1 block text-base font-semibold">{date.getUTCDate()}</span>
                  <span className={`mx-auto mt-1 block h-1 w-1 rounded-full ${dayCount ? selected ? "bg-background" : "bg-primary" : "bg-transparent"}`} />
                </button>;
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <h2 className="min-w-0 truncate font-semibold capitalize">{dateAtNoon(selectedDate).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2>
            <span className="shrink-0 text-xs text-muted-foreground">{selectedAppointments.length} atendimentos</span>
          </div>

          {(() => {
            const localWeekday = dateAtNoon(selectedDate).getUTCDay();
            const override = q.data.dailyAvailability?.find((item: { available_date: string }) => item.available_date === selectedDate);
            type WorkPeriod = { start_time: string; end_time: string };
            const dailyIntervals = Array.isArray(override?.intervals)
              ? override.intervals as unknown as WorkPeriod[]
              : [];
            const periods: WorkPeriod[] = override
              ? override.is_available ? dailyIntervals : []
              : (q.data.weeklyHours ?? [])
                  .filter((item: { day_of_week: number }) => item.day_of_week === localWeekday)
                  .map((item) => ({ start_time: item.start_time, end_time: item.end_time }));
            // Replica exatamente a geração de horários da agenda principal:
            // cada hora dentro do expediente vira uma linha, mesmo quando não há agendamento.
            const workingHours = new Set<string>();
            for (const period of periods) {
              const startMinute = Number(period.start_time.slice(0, 2)) * 60 + Number(period.start_time.slice(3, 5));
              const endMinute = Number(period.end_time.slice(0, 2)) * 60 + Number(period.end_time.slice(3, 5));
              for (let minute = Math.floor(startMinute / 60) * 60; minute < endMinute; minute += 60) {
                workingHours.add(String(Math.floor(minute / 60)).padStart(2, "0"));
              }
            }
            const hours = new Set(workingHours);
            for (const appointment of selectedAppointments) hours.add(timeLabel(appointment.starts_at, timezone).slice(0, 2));
            const allHours = [...hours].sort();
            return allHours.length === 0 ? (
              <div className="rounded-lg border p-7 text-center text-sm text-muted-foreground">Nenhum horário de expediente neste dia.</div>
            ) : (
              <div className="overflow-x-auto overscroll-x-contain rounded-xl border">
                <div className="min-w-[320px]">
                  <div className="grid grid-cols-[64px_minmax(0,1fr)] border-b bg-card">
                    <div className="border-r px-2 py-3 text-xs font-semibold text-muted-foreground">Horário</div>
                    <div className="px-3 py-3 text-sm font-semibold">{q.data.barberName}</div>
                  </div>
                  {allHours.map((hour) => {
                    const hourAppointments = selectedAppointments.filter((appointment: PublicAgendaAppointment) => timeLabel(appointment.starts_at, timezone).slice(0, 2) === hour);
                    const isWorkingHour = workingHours.has(hour);
                    return (
                      <div key={hour} className="grid min-h-[88px] grid-cols-[64px_minmax(0,1fr)] border-b last:border-b-0">
                        <div className="border-r bg-card px-2 pt-4 text-xs tabular-nums text-muted-foreground">{hour}:00</div>
                        <div className="p-2">
                          {isWorkingHour && hourAppointments.length === 0 && (
                            <div className="flex min-h-[68px] items-center justify-center rounded-md border border-dashed border-muted-foreground/25 text-[11px] text-muted-foreground">Livre</div>
                          )}
                          <div className="space-y-2">
                            {hourAppointments.map((appointment: PublicAgendaAppointment) => (
                              <article key={appointment.id} className={`rounded-lg border border-l-4 p-3 shadow-sm ${appointmentTone(appointment)}`}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="font-semibold tabular-nums">{timeLabel(appointment.starts_at, timezone)} – {timeLabel(appointment.ends_at, timezone)}</p>
                                  <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${["cancelado", "concluido", "em_andamento"].includes(appointment.status) ? "bg-white/20 text-white" : "bg-background/70"}`}>{statusLabel(appointment)}</span>
                                </div>
                                <p className="mt-1 text-sm font-semibold">{appointment.customers?.name ?? "Cliente"}</p>
                                <p className="text-sm opacity-75">{appointment.services?.name ?? "Serviço"}</p>
                                <div className="mt-2 flex justify-end border-t border-current/10 pt-2 text-xs opacity-75">{brl(Number(appointment.price))}</div>
                              </article>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </section>
        <p className="text-center text-xs text-muted-foreground">Agenda privada do profissional · Os horários seguem o fuso da barbearia.</p>
      </div>
    </main>
  );
}
