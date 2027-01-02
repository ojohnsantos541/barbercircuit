import { Fragment } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ChangeEvent, type TouchEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, History, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/barber/ui";
import { AppointmentDetails, NewAppointmentDialog, STATUS_LABEL, type Appt } from "@/components/barber/AppointmentForms";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { catalogQuery } from "@/lib/catalog-query";
import { getAppointmentHistoryForDate, getAppointments } from "@/lib/appointments.functions";
import { brl } from "@/lib/format";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getBarberAvailability } from "@/lib/availability.functions";
import { spInstant, spParts } from "@/lib/sp-time";

export const Route = createFileRoute("/_authenticated/painel/agendamentos")({
  head: () => ({
    meta: [
      { title: "Agendamentos — BarberCircuit" },
      { name: "description", content: "Agenda diária dos atendimentos." },
      { property: "og:title", content: "Agendamentos — BarberCircuit" },
      { property: "og:description", content: "Agenda diária dos atendimentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Agenda,
});

const WD = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const iso = (date: Date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
const dateAtNoonUtc = (date: string) => new Date(`${date}T12:00:00Z`);

function Agenda() {
  const { data: cat, isLoading: isCatalogLoading } = useQuery(catalogQuery);
  const timezone = cat?.timezone || "America/Sao_Paulo";
  const [selectedBarberId, setSelectedBarberId] = useState("all");
  const touchStartX = useRef<number | null>(null);
  const [cursor, setCursor] = useState(() => dateAtNoonUtc(spParts(new Date().toISOString(), timezone).date));
  useEffect(() => {
    setCursor(dateAtNoonUtc(spParts(new Date().toISOString(), timezone).date));
  }, [timezone]);
  const selectedDate = iso(cursor);
  const nextDate = new Date(cursor);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const nextDateKey = iso(nextDate);

  const { data: appts = [], error, isLoading, isPlaceholderData } = useQuery({
    queryKey: ["owner-appointments", "day", selectedDate, timezone],
    refetchInterval: 60_000,
    queryFn: () =>
      getAppointments({
        data: {
          from: spInstant(selectedDate, "00:00", timezone),
          to: spInstant(nextDateKey, "00:00", timezone),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const { data: availability, error: availabilityError, isLoading: isAvailabilityLoading } = useQuery({
    queryKey: ["barber-availability"],
    queryFn: () => getBarberAvailability(),
  });

  const barbers = cat?.barbers ?? [];
  const list = appts.map((appointment) => ({
    ...appointment,
    ...spParts(appointment.starts_at, timezone),
  })) as (Appt & { date: string; time: string })[];
  const filteredList =
    selectedBarberId === "all"
      ? list
      : list.filter((appointment) => appointment.barber_id === selectedBarberId);
  const bName = (id: string | null) =>
    barbers.find((barber) => barber.id === id)?.name ?? "Barbeiro removido";
  const columns = barbers.filter(
    (barber) =>
      barber.active || list.some((appointment) => appointment.barber_id === barber.id),
  );
  const visibleBarbers =
    selectedBarberId === "all"
      ? columns
      : columns.filter((barber) => barber.id === selectedBarberId);

  const moveDay = (amount: number) => {
    setCursor((current) => {
      const next = new Date(current);
      next.setUTCDate(next.getUTCDate() + amount);
      return next;
    });
  };
  const goToday = () => setCursor(dateAtNoonUtc(spParts(new Date().toISOString(), timezone).date));
  const handleDaysTouchStart = (event: TouchEvent<HTMLDivElement>) => { touchStartX.current = event.touches[0]?.clientX ?? null; };
  const handleDaysTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null) return;
    const delta = (event.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
    if (Math.abs(delta) > 45) moveDay(delta < 0 ? 1 : -1);
    touchStartX.current = null;
  };
  const weekStart = new Date(cursor);
  weekStart.setUTCDate(weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekStart);
    day.setUTCDate(weekStart.getUTCDate() + index);
    return day;
  });
  const today = spParts(new Date().toISOString(), timezone).date;

  const AppointmentCard = ({ appointment }: { appointment: Appt & { time: string } }) => {
    const statusTone = appointment.status === "concluido"
      ? "border-emerald-700 bg-emerald-600 text-white"
      : appointment.status === "em_andamento"
        ? "border-blue-700 bg-blue-600 text-white"
        : appointment.status === "cancelado"
          ? "border-red-700 bg-red-600 text-white"
          : "border-primary bg-secondary text-foreground";
    const statusLabel = appointment.status === "cancelado" ? "Cancelado"
      : appointment.status === "concluido" ? "Concluído"
      : appointment.status === "em_andamento" ? "Em andamento" : "Confirmado";
    return (
    <AppointmentDetails
      a={appointment}
      barberName={bName(appointment.barber_id)}
      timezone={timezone}
      trigger={
        <button
          type="button"
          className={`block w-full rounded-lg border-l-4 px-3 py-2 text-left text-xs shadow-sm transition-colors hover:brightness-95 ${statusTone}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold tabular-nums">{appointment.time}</span>
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[9px] font-bold uppercase text-white">
              {statusLabel}
            </span>
          </div>
          <span className="mt-1 block truncate text-sm font-semibold">{appointment.customers?.name ?? "—"}</span>
          <div className="truncate opacity-90">{appointment.services?.name ?? ""}</div>
          {selectedBarberId === "all" && <div className="mt-1 truncate text-[10px] font-medium opacity-70">{bName(appointment.barber_id)}</div>}
        </button>
      }
    />
    );
  };

  return (
    <>
      <PageHeader
        demo={false}
        title="Agenda"
        subtitle="Consulte os atendimentos por dia e navegue pelas datas."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <AppointmentAuditDialog timezone={timezone} />
            <NewAppointmentDialog
              date={selectedDate < today ? today : selectedDate}
              trigger={
                <Button>
                  <Plus /> Novo agendamento
                </Button>
              }
            />
          </div>
        }
      />

      {error && (
        <div role="alert" className="panel mb-4 p-4 text-destructive">
          {error.message}
        </div>
      )}
      {availabilityError && (
        <div role="alert" className="panel mb-4 p-4 text-destructive">
          Não foi possível carregar os bloqueios. {availabilityError.message}
        </div>
      )}

      <section className="panel mb-4 space-y-4 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-1">
            <Button
              size="icon"
              variant="outline"
              onClick={() => moveDay(-1)}
              aria-label="Dia anterior"
            >
              <ChevronLeft />
            </Button>
            <Button size="sm" variant="outline" onClick={goToday}>
              Hoje
            </Button>
            <Button
              size="icon"
              variant="outline"
              onClick={() => moveDay(1)}
              aria-label="Próximo dia"
            >
              <ChevronRight />
            </Button>
            <h2 className="ml-2 min-w-0 truncate font-display text-base capitalize sm:text-lg">
              {cursor.toLocaleDateString("pt-BR", { timeZone: "UTC",
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </h2>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <label className="sr-only" htmlFor="agenda-date">
              Escolher data da agenda
            </label>
            <input
              id="agenda-date"
              type="date"
              value={selectedDate}
              onChange={(event) => {
                if (event.target.value) {
                  setCursor(dateAtNoonUtc(event.target.value));
                }
              }}
              className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm sm:flex-none"
            />
            <Select value={selectedBarberId} onValueChange={setSelectedBarberId}>
              <SelectTrigger
                aria-label="Filtrar agenda por barbeiro"
                className="h-10 w-full bg-background sm:w-52"
              >
                <SelectValue placeholder="Todos os barbeiros" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os barbeiros</SelectItem>
                {barbers.map((barber) => (
                  <SelectItem key={barber.id} value={barber.id}>
                    {barber.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="overflow-hidden" onTouchStart={handleDaysTouchStart} onTouchEnd={handleDaysTouchEnd} aria-label="Deslize para navegar entre os dias">
        <div className="grid grid-cols-7 gap-1">
          {weekDays.map((day) => {
            const key = iso(day);
            const selected = key === selectedDate;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setCursor(day)}
                aria-pressed={selected}
                className={`min-w-0 rounded-xl border px-0.5 py-2 text-center transition-colors ${selected ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-accent"}`}
              >
                <span className="block text-[10px]">
                  {WD[(day.getUTCDay() + 6) % 7]}
                </span>
                <span className="mt-1 block text-base font-semibold">
                  {day.getUTCDate()}
                </span>
                <span className={`mx-auto mt-1 block h-1 w-1 rounded-full ${key === selectedDate && list.length > 0 ? selected ? "bg-background" : "bg-primary" : "bg-transparent"}`} />
              </button>
            );
          })}
        </div>
        </div>

      </section>

      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-semibold">Atendimentos do dia</h3>
        <span className="text-xs text-muted-foreground">
          {filteredList.length} {filteredList.length === 1 ? "agendamento" : "agendamentos"}
        </span>
      </div>

      {(isLoading || isPlaceholderData || isCatalogLoading || isAvailabilityLoading) && (
        <div className="panel p-6 text-center text-sm text-muted-foreground">
          Carregando agenda...
        </div>
      )}
      {!isLoading && !isPlaceholderData && !isCatalogLoading && visibleBarbers.length === 0 && (
        <div className="panel p-10 text-center text-sm text-muted-foreground">
          Cadastre barbeiros para visualizar a agenda.
        </div>
      )}
      {!isLoading && !isPlaceholderData && !isCatalogLoading && !isAvailabilityLoading && visibleBarbers.length > 0 && (() => {
        const schedules = visibleBarbers.map((barber) => {
          const appointments = filteredList
            .filter((appointment) => appointment.barber_id === barber.id)
            .slice()
            .sort((first, second) => first.time.localeCompare(second.time));
          const override = availability?.daily?.find(
            (item: { barber_id: string; available_date: string }) =>
              item.barber_id === barber.id && item.available_date === selectedDate,
          ) as { is_available: boolean; intervals: { start_time: string; end_time: string }[] } | undefined;
          const periods = override
            ? override.is_available ? override.intervals ?? [] : []
            : (availability?.hours ?? []).filter(
                (item: { barber_id: string; day_of_week: number }) =>
                  item.barber_id === barber.id && item.day_of_week === cursor.getDay(),
              );
          const hours = new Set<string>();
          for (const period of periods) {
            const startMinute = Number(period.start_time.slice(0, 2)) * 60 + Number(period.start_time.slice(3, 5));
            const endMinute = Number(period.end_time.slice(0, 2)) * 60 + Number(period.end_time.slice(3, 5));
            for (let minute = Math.floor(startMinute / 60) * 60; minute < endMinute; minute += 60) {
              hours.add(String(Math.floor(minute / 60)).padStart(2, "0"));
            }
          }
          for (const appointment of appointments) hours.add(appointment.time.slice(0, 2));
          return { barber, appointments, hours };
        });
        const allHours = [...new Set(schedules.flatMap((schedule) => [...schedule.hours]))].sort();
        return (
          <section className="panel overflow-hidden">
            {allHours.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Nenhum horário de expediente cadastrado para este dia.
              </div>
            ) : (
              <div className="overflow-x-auto overscroll-x-contain">
                <div
                  className="grid min-w-full"
                  style={{ gridTemplateColumns: "72px repeat(" + schedules.length + ", minmax(210px, 1fr))" }}
                >
                  <div className="sticky left-0 z-20 border-b border-r bg-card px-2 py-3 text-xs font-semibold text-muted-foreground">
                    Horário
                  </div>
                  {schedules.map(({ barber, appointments }) => (
                    <div key={barber.id} className="border-b border-r bg-card px-3 py-3">
                      <p className="truncate text-sm font-semibold">{barber.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {appointments.length} {appointments.length === 1 ? "agendamento" : "agendamentos"}
                      </p>
                    </div>
                  ))}
                  {allHours.map((hour) => (
                    <Fragment key={hour}>
                      <div className="sticky left-0 z-10 min-h-[88px] border-b border-r bg-card px-2 pt-4 text-xs tabular-nums text-muted-foreground">
                        {hour}:00
                      </div>
                      {schedules.map(({ barber, appointments, hours }) => {
                        const hourAppointments = appointments.filter((appointment) => appointment.time.slice(0, 2) === hour);
                        return (
                          <div key={barber.id + "-" + hour} className="min-h-[88px] border-b border-r p-2">
                            {hours.has(hour) && hourAppointments.length === 0 && (
                              <div className="flex min-h-[68px] items-center justify-center rounded-md border border-dashed border-muted-foreground/25 text-[11px] text-muted-foreground">
                                Livre
                              </div>
                            )}
                            <div className="space-y-2">
                              {hourAppointments.map((appointment) => (
                                <AppointmentCard key={appointment.id} appointment={appointment} />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </Fragment>
                  ))}
                </div>
              </div>
            )}
          </section>
        );
      })()}

      <p className="mt-3 text-xs text-muted-foreground">
        Selecione uma data passada para consultar os atendimentos anteriores. Clique em um
        agendamento para ver os detalhes e o histórico de alterações.
      </p>
    </>
  );
}


function AppointmentAuditDialog({ timezone }: { timezone: string }) {
  const [open, setOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => spParts(new Date().toISOString(), timezone).date);
  useEffect(() => { setSelectedDate(spParts(new Date().toISOString(), timezone).date); }, [timezone]);
  const getHistory = useServerFn(getAppointmentHistoryForDate);
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ["owner-appointment-history", selectedDate, timezone],
    queryFn: () => getHistory({ data: { date: selectedDate } }),
    enabled: open,
  });

  const labels: Record<string, string> = {
    created: "Agendamento registrado",
    updated: "Agendamento atualizado",
    cancelled: "Agendamento cancelado",
    deleted: "Agendamento excluído",
    completed: "Atendimento concluído",
  };
  const fields: [string, string][] = [
    ["customer_name", "Cliente"],
    ["service_name", "Serviço"],
    ["barber_name", "Barbeiro"],
    ["starts_at", "Início"],
    ["ends_at", "Término"],
    ["status", "Status"],
    ["price", "Valor"],
  ];
  const formatValue = (key: string, value: unknown) => {
    if (value === null || value === undefined || value === "") return "—";
    if (key === "price") return brl(Number(value));
    if (key === "status") return STATUS_LABEL[String(value)] ?? String(value);
    if (key === "starts_at" || key === "ends_at") {
      return new Date(String(value)).toLocaleString("pt-BR", { timeZone: timezone });
    }
    return String(value);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <History /> Auditoria
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Registros de auditoria</DialogTitle>
          <DialogDescription>
            Consulte alterações, cancelamentos, conclusões e exclusões de agendamentos.
          </DialogDescription>
        </DialogHeader>
        <label className="text-sm font-medium" htmlFor="audit-date">Data do atendimento</label>
        <input
          id="audit-date"
          type="date"
          value={selectedDate}
          onChange={(event: ChangeEvent<HTMLInputElement>) => setSelectedDate(event.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        />
        {isLoading && <p className="py-5 text-sm text-muted-foreground">Carregando registros...</p>}
        {isError && <p role="alert" className="py-5 text-sm text-destructive">Não foi possível carregar os registros desta data.</p>}
        {!isLoading && !isError && data.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhum registro encontrado nesta data.</p>
        )}
        <div className="max-h-[55dvh] space-y-4 overflow-y-auto pr-1">
          {data.map((event: {
            id: string;
            appointment_id: string;
            event_type: string;
            actor_name: string | null;
            occurred_at: string;
            old_values: Record<string, unknown> | null;
            new_values: Record<string, unknown> | null;
            audit_values: Record<string, unknown> | null;
          }) => {
            const values = event.audit_values ?? event.new_values ?? event.old_values ?? {};
            return (
              <article key={event.id} className="space-y-2 border-l-2 pl-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">{labels[event.event_type] ?? "Agendamento registrado"}</h3>
                  <time className="text-xs text-muted-foreground">
                    {new Date(event.occurred_at).toLocaleString("pt-BR", {
                      timeZone: timezone,
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
                <p className="text-xs text-muted-foreground">
                  Responsável: {event.actor_name} · Código: {event.appointment_id.slice(0, 8)}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {fields.map(([key, title]) => (
                    <div key={key} className="rounded-md bg-secondary/60 px-3 py-2 text-xs">
                      <p className="mb-1 font-medium text-muted-foreground">{title}</p>
                      <p className="break-words">
                        {key === "status" && event.event_type === "deleted"
                          ? "Excluído"
                          : formatValue(key, values[key])}
                      </p>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
