import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, History, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/barber/ui";
import { AppointmentDetails, NewAppointmentDialog, STATUS_LABEL, type Appt } from "@/components/barber/AppointmentForms";
import { catalogQuery } from "@/lib/catalog-query";
import { getAppointments, getAppointmentHistoryForDate } from "@/lib/appointments.functions";
import { brl } from "@/lib/format";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getBarberAvailability } from "@/lib/availability.functions";
import { spInstant, spParts } from "@/lib/sp-time";

export const Route = createFileRoute("/_authenticated/painel/agendamentos")({
  head: () => ({ meta: [{ title: "Agendamentos — BarberCircuit" }, { name: "description", content: "Calendário diário, semanal e mensal dos atendimentos." }, { property: "og:title", content: "Agendamentos — BarberCircuit" }, { property: "og:description", content: "Calendário diário, semanal e mensal dos atendimentos." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Agenda,
});

type View = "dia" | "semana" | "mes";
const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
const WD = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function monthQuery(cursor: Date) {
  const start = new Date(cursor.getFullYear(), cursor.getMonth(), 1 - 7); const end = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 8);
  return queryOptions({ queryKey: ["owner-appointments", iso(start)], queryFn: () => getAppointments({ data: { from: spInstant(iso(start), "00:00"), to: spInstant(iso(end), "00:00") } }), placeholderData: keepPreviousData });
}

function Agenda() {
  const [section, setSection] = useState<"agenda" | "historico">("agenda");
  const [view, setView] = useState<View>("mes");
  const [selectedBarberId, setSelectedBarberId] = useState("all");
  const [cursor, setCursor] = useState(() => new Date());
  const { data: appts = [], error } = useQuery({ ...monthQuery(cursor), enabled: section === "agenda" });
  const { data: cat } = useQuery({ ...catalogQuery, enabled: section === "agenda" });
  const { data: availability, error: availabilityError } = useQuery({ queryKey: ["barber-availability"], queryFn: () => getBarberAvailability(), enabled: section === "agenda" });
  const barbers = cat?.barbers ?? [];
  const list = appts.map((a) => ({ ...a, ...spParts(a.starts_at) })) as (Appt & { date: string; time: string })[];
  const filteredList = selectedBarberId === "all" ? list : list.filter((a) => a.barber_id === selectedBarberId);
  const byDate = (d: string) => filteredList.filter((a) => a.date === d);
  const bName = (id: string | null) => barbers.find((b) => b.id === id)?.name ?? "Barbeiro removido";
  const today = iso(new Date());
  const move = (n: number) => { const d = new Date(cursor); if (view === "dia") d.setDate(d.getDate() + n); else if (view === "semana") d.setDate(d.getDate() + 7 * n); else d.setMonth(d.getMonth() + n); setCursor(d); };
  const weekStart = new Date(cursor); weekStart.setDate(cursor.getDate() - cursor.getDay());
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(weekStart.getDate() + i); return d; });
  const agendaWeek = week;
  const label = view === "dia" ? cursor.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })
    : view === "semana" ? `${(week[0] ?? cursor).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })} – ${(week[6] ?? cursor).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}`
    : cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  const Card = ({ a }: { a: Appt & { time: string } }) => (
    <AppointmentDetails a={a} barberName={bName(a.barber_id)} trigger={
      <button className={`block w-full rounded-md border-l-2 bg-secondary px-2 py-1.5 text-left text-xs hover:bg-accent ${a.status === "cancelado" ? "border-destructive opacity-50" : a.status === "concluido" ? "border-success" : "border-primary"}`}>
        <div className="truncate font-medium"><span className="text-primary">{a.time}</span> {a.customers?.name ?? "—"}</div><div className="truncate text-muted-foreground">{a.services?.name ?? ""}</div>
      </button>} />
  );
  const cols = barbers.filter((b) => b.active || list.some((a) => a.barber_id === b.id));
  const dayCols = selectedBarberId === "all" ? cols : cols.filter((b) => b.id === selectedBarberId);

  return (
    <>
      <PageHeader demo={false} title="Agendamentos" subtitle={section === "agenda" ? "Acompanhe a agenda de toda a equipe" : "Consulte um registro atualizado por agendamento"} action={section === "agenda" ? <NewAppointmentDialog date={iso(cursor)} trigger={<Button><Plus /> Novo agendamento</Button>} /> : undefined} />
      {section === "agenda" && error && <div role="alert" className="panel mb-4 p-4 text-destructive">{error.message}</div>}
      {section === "agenda" && availabilityError && <div role="alert" className="panel mb-4 p-4 text-destructive">Não foi possível carregar os bloqueios. {availabilityError.message}</div>}
      <div className="mb-4 flex flex-col gap-3">
        <div className="panel flex w-full rounded-lg bg-secondary p-1">
          <button onClick={() => setSection("agenda")} className={`min-h-11 flex-1 rounded-md px-3 py-2 text-sm font-medium ${section === "agenda" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground"}`}>Agenda</button>
          <button onClick={() => setSection("historico")} className={`min-h-11 flex-1 rounded-md px-3 py-2 text-sm font-medium ${section === "historico" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground"}`}><History className="mr-1.5 inline h-4 w-4" />Histórico</button>
        </div>
        {section === "agenda" ? (<div className="panel flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
        {view !== "mes" && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
            <Button size="icon" variant="ghost" onClick={() => move(-1)} aria-label="Anterior"><ChevronLeft /></Button>
            <Button size="sm" variant="outline" onClick={() => setCursor(new Date())}>Hoje</Button>
            <Button size="icon" variant="ghost" onClick={() => move(1)} aria-label="Próximo"><ChevronRight /></Button>
            <span className="ml-1 min-w-0 flex-1 truncate font-display text-lg capitalize sm:ml-2 sm:text-xl">{label}</span>
          </div>
        )}
        <div className="w-full sm:w-56">
          <Select value={selectedBarberId} onValueChange={setSelectedBarberId}>
            <SelectTrigger aria-label="Filtrar agenda por barbeiro" className="h-10 bg-background">
              <SelectValue placeholder="Todos os barbeiros" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os barbeiros</SelectItem>
              {barbers.map((barber) => (
                <SelectItem key={barber.id} value={barber.id}>{barber.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>) : null}
      </div>

      {section === "agenda" ? (<div>
      {view === "dia" && (dayCols.length === 0 ? <div className="panel p-10 text-center text-muted-foreground">Cadastre barbeiros para ver a agenda do dia.</div> : (
        <div className="panel hidden overflow-x-auto lg:block">
          <div className="grid min-w-[640px]" style={{ gridTemplateColumns: `70px repeat(${dayCols.length}, 1fr)` }}>
            <div className="border-b p-3" />
            {dayCols.map((b) => <div key={b.id} className="border-b border-l p-3 text-sm font-semibold">{b.name}</div>)}
            {HOURS.map((h) => (
              <div key={h} className="contents">
                <div className="border-b p-3 text-xs text-muted-foreground">{h}:00</div>
                {dayCols.map((b) => <div key={b.id} className="min-h-16 space-y-1 border-b border-l p-1.5">{byDate(iso(cursor)).filter((x) => x.barber_id === b.id && x.time.startsWith(h)).map((a) => <Card key={a.id} a={a} />)}</div>)}
              </div>
            ))}
          </div>
        </div>
      ))}

      {view === "dia" && dayCols.length > 0 && (
        <div className="space-y-3 lg:hidden">
          {dayCols.map((b) => {
            const items = byDate(iso(cursor)).filter((a) => a.barber_id === b.id).sort((a, z) => a.time.localeCompare(z.time));
            return <section key={b.id} className="panel p-3">
              <h3 className="mb-2 text-sm font-semibold">{b.name}</h3>
              {items.length ? <div className="space-y-2">{items.map((a) => <Card key={a.id} a={a} />)}</div> : <p className="py-2 text-xs text-muted-foreground">Sem atendimentos neste dia.</p>}
            </section>;
          })}
        </div>
      )}

      {view === "semana" && (
        <>
          {agendaWeek.length === 0 && <div className="panel p-6 text-center text-sm text-muted-foreground">Não há barbeiros cadastrados para exibir nesta semana.</div>}
          <div className={agendaWeek.length === 0 ? "hidden" : "space-y-3 lg:hidden"}>
            {agendaWeek.map((d) => { const k = iso(d); const items = byDate(k); return <section key={k} className="panel p-3">
              <div className={`mb-2 flex items-center justify-between border-b pb-2 ${k === today ? "text-primary" : ""}`}>
                <span className="text-xs uppercase text-muted-foreground">{WD[d.getDay()]}</span>
                <span className="font-display text-xl">{d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}</span>
              </div>
              {items.length ? <div className="space-y-2">{items.map((a) => <Card key={a.id} a={a} />)}</div> : <p className="py-2 text-xs text-muted-foreground">Sem atendimentos.</p>}
            </section>; })}
          </div>
          <div className="panel hidden overflow-x-auto lg:block">
          <div className="grid min-w-[860px]" style={{ gridTemplateColumns: `repeat(${agendaWeek.length}, minmax(120px, 1fr))` }}>
            {agendaWeek.map((d) => { const k = iso(d); const items = byDate(k); return (
              <div key={k} className="min-h-96 border-l first:border-l-0">
                <div className={`border-b p-3 text-center ${k === today ? "text-primary" : ""}`}><div className="text-xs uppercase text-muted-foreground">{WD[d.getDay()]}</div><div className="font-display text-2xl">{d.getDate()}</div></div>
                <div className="space-y-1.5 p-1.5">{items.map((a) => <Card key={a.id} a={a} />)}</div>
              </div>); })}
          </div>
          </div>
        </>
      )}

      {view === "mes" && (() => {
        const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
        const gridStart = new Date(first);
        gridStart.setDate(1 - first.getDay());
        const cells = Array.from({ length: 42 }, (_, i) => {
          const day = new Date(gridStart);
          day.setDate(gridStart.getDate() + i);
          return day;
        });
        const selectedDate = iso(cursor);
        const moveMonth = (amount: number) => setCursor((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
        return (
          <div className="panel mt-4 space-y-4 p-3 sm:p-4">
            <div className="rounded-lg border p-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <Button size="icon" variant="ghost" onClick={() => moveMonth(-1)} aria-label="Mês anterior"><ChevronLeft /></Button>
                <h3 className="font-display text-lg capitalize">{cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</h3>
                <Button size="icon" variant="ghost" onClick={() => moveMonth(1)} aria-label="Próximo mês"><ChevronRight /></Button>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {WD.map((day) => <div key={day} className="py-1 text-center text-xs text-muted-foreground">{day}</div>)}
                {cells.map((day) => {
                  const key = iso(day);
                  const count = filteredList.filter((appointment) => appointment.date === key && appointment.status !== "cancelado").length;
                  const inMonth = day.getMonth() === cursor.getMonth();
                  const selected = key === selectedDate;
                  return (
                    <button key={key} type="button" onClick={() => setCursor(day)}
                      aria-pressed={selected}
                      className={`min-h-14 rounded-md px-1 py-1 text-sm transition-colors hover:bg-accent ${selected ? "bg-primary text-primary-foreground hover:bg-primary/90" : inMonth ? "" : "text-muted-foreground/40"}`}>
                      <span className="block">{day.getDate()}</span>
                      {count > 0 && <span className={`mt-0.5 block text-[10px] leading-tight ${selected ? "text-primary-foreground/80" : "text-primary"}`}>{count} agend.</span>}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Selecione um dia para consultar a agenda.</p>
                <Button size="sm" variant="outline" onClick={() => setCursor(new Date())}>Hoje</Button>
              </div>
            </div>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Agenda de {cursor.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</h3>
                <span className="text-xs text-muted-foreground">{byDate(selectedDate).length} agendamentos</span>
              </div>
              {dayCols.length === 0 ? (
                <div className="rounded-lg border p-5 text-center text-sm text-muted-foreground">Cadastre barbeiros para visualizar a agenda.</div>
              ) : dayCols.map((barber) => {
                const items = byDate(selectedDate).filter((appointment) => appointment.barber_id === barber.id).sort((a, b) => a.time.localeCompare(b.time));
                return (
                  <section key={barber.id} className="rounded-lg border p-3">
                    <h4 className="mb-2 text-sm font-semibold">{barber.name}</h4>
                    {items.length ? (
                      <div className="space-y-2">{items.map((appointment) => <Card key={appointment.id} a={appointment} />)}</div>
                    ) : (
                      <p className="py-2 text-xs text-muted-foreground">Sem atendimentos neste dia.</p>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        );
      })()}
      <p className="mt-3 text-xs text-muted-foreground">Agenda livre 24 horas no fuso de São Paulo. Clique em um atendimento para mudar o status ou excluir.</p>
      </div>) : null}
      {section === "historico" && <HistoryView />}
    </>
  );
}


function HistoryView() {
  const getHistory = useServerFn(getAppointmentHistoryForDate);
  const [selectedDate, setSelectedDate] = useState(() => iso(new Date()));
  const [monthCursor, setMonthCursor] = useState(() => new Date());
  const { data, isLoading, isError } = useQuery({
    queryKey: ["owner-appointment-history", selectedDate],
    queryFn: () => getHistory({ data: { date: selectedDate } }),
  });
  const labels: Record<string, string> = {
    created: "Agendamento registrado",
    updated: "Agendamento atualizado",
    cancelled: "Agendamento cancelado",
    deleted: "Agendamento excluído",
    completed: "Atendimento concluído",
  };
  const fields: [string, string][] = [
    ["customer_name", "Cliente"], ["service_name", "Serviço"], ["barber_name", "Barbeiro"],
    ["starts_at", "Início"], ["ends_at", "Término"], ["status", "Status"], ["price", "Valor"],
  ];
  const formatValue = (key: string, value: unknown) => {
    if (value === null || value === undefined || value === "") return "—";
    if (key === "price") return brl(Number(value));
    if (key === "status") return STATUS_LABEL[String(value)] ?? String(value);
    if (key === "starts_at" || key === "ends_at") return new Date(String(value)).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
    return String(value);
  };
  const first = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
  const gridStart = new Date(first);
  gridStart.setDate(1 - first.getDay());
  const days = Array.from({ length: 42 }, (_, i) => {
    const day = new Date(gridStart);
    day.setDate(gridStart.getDate() + i);
    return day;
  });
  const moveMonth = (amount: number) => setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  return (
    <section className="panel mt-4 space-y-4 p-4 sm:p-5">
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><History className="h-4 w-4" />Um registro atualizado para cada agendamento</div>
      <div className="rounded-lg border p-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Button size="icon" variant="ghost" onClick={() => moveMonth(-1)} aria-label="Mês anterior"><ChevronLeft /></Button>
          <h3 className="font-display text-lg capitalize">{monthCursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</h3>
          <Button size="icon" variant="ghost" onClick={() => moveMonth(1)} aria-label="Próximo mês"><ChevronRight /></Button>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {WD.map((day) => <div key={day} className="py-1 text-center text-xs text-muted-foreground">{day}</div>)}
          {days.map((day) => {
            const key = iso(day);
            const inMonth = day.getMonth() === monthCursor.getMonth();
            const selected = key === selectedDate;
            return <button key={key} type="button" onClick={() => setSelectedDate(key)}
              aria-pressed={selected}
              className={`min-h-10 rounded-md text-sm transition-colors hover:bg-accent ${selected ? "bg-primary text-primary-foreground hover:bg-primary/90" : inMonth ? "" : "text-muted-foreground/40"}`}>
              {day.getDate()}
            </button>;
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">Selecione um dia para consultar os registros.</p>
          <Button size="sm" variant="outline" onClick={() => { const now = new Date(); setMonthCursor(now); setSelectedDate(iso(now)); }}>Hoje</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Atendimentos de {new Date(selectedDate + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })}</h3>
        <span className="text-xs text-muted-foreground">{data?.length ?? 0} agendamentos</span>
      </div>
      {isLoading && <p className="py-6 text-sm text-muted-foreground">Carregando histórico...</p>}
      {isError && <p role="alert" className="py-6 text-sm text-destructive">Não foi possível carregar o histórico desta data.</p>}
      {!isLoading && !isError && data?.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nenhum evento registrado nesta data.</p>}
      {data?.map((event: any) => {
        const values = event.new_values ?? event.old_values ?? {};
        const appointmentStartsAt = values.starts_at;
        return <article key={event.id} className="space-y-2 border-l-2 pl-3 sm:pl-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3 className="text-sm font-semibold">{labels[event.event_type] ?? "Agendamento registrado"}</h3>
            <time className="text-xs text-muted-foreground">Última atualização: {new Date(event.occurred_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
          </div>
          <p className="text-xs text-muted-foreground">Responsável pela última atualização: {event.actor_name}</p>
          <p className="text-xs text-muted-foreground">Código do agendamento: {event.appointment_id.slice(0, 8)}</p>
          <p className="text-xs font-medium">Data do atendimento: {formatValue("starts_at", appointmentStartsAt)}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {fields.map(([key, title]) => <div key={key} className="rounded-md bg-secondary/60 px-3 py-2 text-xs">
              <p className="mb-1 font-medium text-muted-foreground">{title}</p>
              <p className="break-words">{key === "status" && event.event_type === "deleted" ? "Excluído" : formatValue(key, values[key])}</p>
            </div>)}
            {event.event_type === "deleted" && values.status && (
              <div className="rounded-md bg-secondary/60 px-3 py-2 text-xs">
                <p className="mb-1 font-medium text-muted-foreground">Status antes da exclusão</p>
                <p className="break-words">{formatValue("status", values.status)}</p>
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">Criado em: {new Date(event.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
        </article>;
      })}
    </section>
  );
}
