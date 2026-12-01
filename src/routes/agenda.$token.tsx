import { useEffect, useMemo, useState } from "react";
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

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

function fmt(value: string, style: Intl.DateTimeFormatOptions, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", { ...style, timeZone: timezone }).format(new Date(value));
}

function dayKey(value: string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values['year']}-${values['month']}-${values['day']}`;
}

function Agenda() {
  const { token } = Route.useParams();
  const qc = useQueryClient();
  const [cursor, setCursor] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => iso(new Date()));
  const month = monthKey(cursor);
  const queryKey = ["public-barber-agenda", token, month];
  const q = useQuery({
    queryKey,
    queryFn: () => getPublicBarberAgenda({ data: { token, month } }),
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const channel = supabase.channel(`barber-agenda:${token}`, { config: { private: false } })
      .on("broadcast", { event: "agenda_changed" }, () => void qc.invalidateQueries({ queryKey: ["public-barber-agenda", token] }))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [token, qc]);

  const appointments = q.data?.appointments ?? [];
  const timezone = q.data?.timezone || "America/Sao_Paulo";
  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date;
    });
  }, [cursor]);
  const selectedAppointments = appointments
    .filter((appointment: any) => dayKey(appointment.starts_at, timezone) === selectedDate)
    .sort((a: any, b: any) => a.starts_at.localeCompare(b.starts_at));
  const countForDay = (date: Date) => appointments.filter((appointment: any) => dayKey(appointment.starts_at, timezone) === iso(date)).length;
  const moveMonth = (amount: number) => {
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
    setSelectedDate((current) => {
      const next = new Date(cursor.getFullYear(), cursor.getMonth() + amount, 1);
      const day = Number(current.slice(-2));
      const max = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(day, max));
      return iso(next);
    });
  };
  const goToday = () => {
    const today = new Date();
    setCursor(today);
    setSelectedDate(iso(today));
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
          <div className="rounded-lg border p-2.5 sm:p-3">
            <div className="mb-3 flex items-center justify-between gap-2">
              <button type="button" onClick={() => moveMonth(-1)} aria-label="Mês anterior" className="grid h-10 w-10 place-items-center rounded-md hover:bg-accent"><ChevronLeft className="h-5 w-5" /></button>
              <h2 className="font-display text-lg font-semibold capitalize sm:text-xl">{cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</h2>
              <button type="button" onClick={() => moveMonth(1)} aria-label="Próximo mês" className="grid h-10 w-10 place-items-center rounded-md hover:bg-accent"><ChevronRight className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((weekday) => <div key={weekday} className="py-1 text-center text-[11px] font-medium text-muted-foreground sm:text-xs">{weekday}</div>)}
              {cells.map((date) => {
                const key = iso(date);
                const inMonth = date.getMonth() === cursor.getMonth();
                const selected = key === selectedDate;
                const count = countForDay(date);
                return (
                  <button key={key} type="button" onClick={() => { setSelectedDate(key); if (!inMonth) setCursor(new Date(date.getFullYear(), date.getMonth(), 1)); }} aria-pressed={selected}
                    className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 py-1 text-sm transition-colors hover:bg-accent sm:min-h-14 ${selected ? "bg-primary text-primary-foreground hover:bg-primary/90" : inMonth ? "" : "text-muted-foreground/40"}`}>
                    <span>{date.getDate()}</span>
                    {count > 0 && <span className={`text-[9px] leading-tight sm:text-[10px] ${selected ? "text-primary-foreground/80" : "text-primary"}`}>{count} ag.</span>}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">Toque em um dia para ver os atendimentos.</p>
              <button type="button" onClick={goToday} className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent">Hoje</button>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Atendimentos de {new Date(selectedDate + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</h2>
              <span className="text-xs text-muted-foreground">{selectedAppointments.length} agendamentos</span>
            </div>
            {selectedAppointments.length === 0 ? (
              <div className="rounded-lg border p-7 text-center text-sm text-muted-foreground">Nenhum atendimento neste dia.</div>
            ) : selectedAppointments.map((appointment: any) => (
              <article key={appointment.id} className="rounded-lg border p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-2xl font-semibold tabular-nums">{fmt(appointment.starts_at, { hour: "2-digit", minute: "2-digit" }, timezone)} – {fmt(appointment.ends_at, { hour: "2-digit", minute: "2-digit" }, timezone)}</p>
                    <p className="mt-1 text-sm font-medium">{appointment.customers?.name ?? "Cliente"}</p>
                    <p className="text-sm text-muted-foreground">{appointment.services?.name ?? "Serviço"}</p>
                  </div>
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-xs text-primary">{appointment.status === "concluido" ? "Concluído" : appointment.status === "em_andamento" ? "Em andamento" : "Confirmado"}</span>
                </div>
                <div className="mt-3 flex justify-end border-t pt-3 text-sm text-muted-foreground">{brl(Number(appointment.price))}</div>
              </article>
            ))}
          </div>
        </section>
        <p className="text-center text-xs text-muted-foreground">Agenda privada do profissional · Os horários seguem o fuso da barbearia.</p>
      </div>
    </main>
  );
}
