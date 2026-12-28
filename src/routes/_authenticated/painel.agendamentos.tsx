import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRef, useState, type ChangeEvent, type TouchEvent } from "react";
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

const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
const WD = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const todayInSaoPaulo = () =>
  new Date(`${spParts(new Date().toISOString()).date}T12:00:00`);
type ServiceFilter = "all" | "cabelo" | "barba" | "sobrancelha";
const serviceCategory = (name: string): Exclude<ServiceFilter, "all"> | "outro" => {
  const normalized = name.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase();
  if (normalized.includes("sobrancelha")) return "sobrancelha";
  if (normalized.includes("barba")) return "barba";
  if (normalized.includes("cabelo") || normalized.includes("corte") || normalized.includes("escova") || normalized.includes("quimica")) return "cabelo";
  return "outro";
};

function Agenda() {
  const [selectedBarberId, setSelectedBarberId] = useState("all");
  const [selectedService, setSelectedService] = useState<ServiceFilter>("all");
  const touchStartX = useRef<number | null>(null);
  const [cursor, setCursor] = useState(todayInSaoPaulo);
  const selectedDate = iso(cursor);
  const nextDate = new Date(cursor);
  nextDate.setDate(nextDate.getDate() + 1);
  const nextDateKey = iso(nextDate);

  const { data: appts = [], error, isLoading, isPlaceholderData } = useQuery({
    queryKey: ["owner-appointments", "day", selectedDate],
    queryFn: () =>
      getAppointments({
        data: {
          from: spInstant(selectedDate, "00:00"),
          to: spInstant(nextDateKey, "00:00"),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const { data: cat, isLoading: isCatalogLoading } = useQuery(catalogQuery);
  const { error: availabilityError } = useQuery({
    queryKey: ["barber-availability"],
    queryFn: () => getBarberAvailability(),
  });

  const barbers = cat?.barbers ?? [];
  const list = appts.map((appointment) => ({
    ...appointment,
    ...spParts(appointment.starts_at),
  })) as (Appt & { date: string; time: string })[];
  const filteredList = list.filter((appointment) => {
    const barberMatches = selectedBarberId === "all" || appointment.barber_id === selectedBarberId;
    const serviceMatches = selectedService === "all" || serviceCategory(appointment.services?.name ?? "") === selectedService;
    return barberMatches && serviceMatches;
  });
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
      next.setDate(next.getDate() + amount);
      return next;
    });
  };
  const goToday = () => setCursor(todayInSaoPaulo());
  const handleDaysTouchStart = (event: TouchEvent<HTMLDivElement>) => { touchStartX.current = event.touches[0]?.clientX ?? null; };
  const handleDaysTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null) return;
    const delta = (event.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
    if (Math.abs(delta) > 45) moveDay(delta < 0 ? 1 : -1);
    touchStartX.current = null;
  };
  const weekStart = new Date(cursor);
  weekStart.setDate(weekStart.getDate() - weekStart.getDay());
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekStart);
    day.setDate(weekStart.getDate() + index);
    return day;
  });
  const today = spParts(new Date().toISOString()).date;

  const AppointmentCard = ({ appointment }: { appointment: Appt & { time: string } }) => {
    const category = serviceCategory(appointment.services?.name ?? "");
    const late = appointment.status !== "cancelado" && appointment.status !== "concluido" && new Date(appointment.starts_at).getTime() < Date.now();
    const tone = category === "barba" ? "border-emerald-600 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100" : category === "sobrancelha" ? "border-violet-500 bg-violet-50 text-violet-950 dark:bg-violet-950/30 dark:text-violet-100" : "border-blue-500 bg-blue-50 text-blue-950 dark:bg-blue-950/30 dark:text-blue-100";
    return (
    <AppointmentDetails
      a={appointment}
      barberName={bName(appointment.barber_id)}
      trigger={
        <button
          type="button"
          className={`block w-full rounded-lg border-l-4 px-3 py-2 text-left text-xs shadow-sm transition-colors hover:brightness-[0.98] ${late ? "border-destructive bg-rose-100 text-rose-950 dark:bg-rose-950/40 dark:text-rose-100" : appointment.status === "cancelado" ? "border-muted-foreground bg-muted opacity-60" : appointment.status === "concluido" ? "border-emerald-700 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100" : tone}`}
        >
          <div className="truncate font-medium">
            <span className="mr-1 font-bold">{appointment.time}</span>
            {late && <span className="float-right rounded-full bg-destructive px-2 py-0.5 text-[9px] font-bold text-white">ATRASADO</span>}
            <span className="block truncate text-sm font-semibold">{appointment.customers?.name ?? "—"}</span>
          </div>
          <div className="truncate opacity-75">{appointment.services?.name ?? ""}</div>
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
            <AppointmentAuditDialog />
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
              variant="ghost"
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
              variant="ghost"
              onClick={() => moveDay(1)}
              aria-label="Próximo dia"
            >
              <ChevronRight />
            </Button>
            <h2 className="ml-2 min-w-0 truncate font-display text-base capitalize sm:text-lg">
              {cursor.toLocaleDateString("pt-BR", {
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
                  setCursor(new Date(`${event.target.value}T12:00:00`));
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

        <div className="-mx-1 overflow-x-auto overscroll-x-contain touch-pan-y" onTouchStart={handleDaysTouchStart} onTouchEnd={handleDaysTouchEnd} aria-label="Deslize para navegar entre os dias">
        <div className="grid min-w-[490px] grid-cols-7 gap-1 px-1">
          {weekDays.map((day) => {
            const key = iso(day);
            const selected = key === selectedDate;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setCursor(day)}
                aria-pressed={selected}
                className={`min-w-0 rounded-md px-1 py-2 text-center transition-colors hover:bg-accent ${
                  selected
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : key === today
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground"
                }`}
              >
                <span className="block text-[10px] uppercase sm:text-xs">
                  {WD[day.getDay()]}
                </span>
                <span className="mt-1 block text-sm font-semibold sm:text-base">
                  {day.getDate()}
                </span>
              </button>
            );
          })}
        </div>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Filtrar por serviço">
          {([{ value: "all", label: "Todos", dot: "bg-foreground" }, { value: "cabelo", label: "Cabelo", dot: "bg-blue-500" }, { value: "barba", label: "Barba", dot: "bg-emerald-600" }, { value: "sobrancelha", label: "Sobrancelha", dot: "bg-violet-500" }] as const).map((filter) => (
            <button key={filter.value} type="button" onClick={() => setSelectedService(filter.value)} aria-pressed={selectedService === filter.value} className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium ${selectedService === filter.value ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-accent"}`}>
              <span className={`h-2.5 w-2.5 rounded-full ${filter.dot}`} />{filter.label}
            </button>
          ))}
        </div>
      </section>

      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-semibold">Atendimentos do dia</h3>
        <span className="text-xs text-muted-foreground">
          {filteredList.length} {filteredList.length === 1 ? "agendamento" : "agendamentos"}
        </span>
      </div>

      {(isLoading || isPlaceholderData || isCatalogLoading) && (
        <div className="panel p-6 text-center text-sm text-muted-foreground">
          Carregando agenda...
        </div>
      )}
      {!isLoading && !isPlaceholderData && !isCatalogLoading && visibleBarbers.length === 0 && (
        <div className="panel p-10 text-center text-sm text-muted-foreground">
          Cadastre barbeiros para visualizar a agenda.
        </div>
      )}
      {!isLoading && !isPlaceholderData && !isCatalogLoading && visibleBarbers.length > 0 && (
        <>
          <div className="panel hidden overflow-x-auto lg:block">
            <div
              className="grid min-w-[640px]"
              style={{
                gridTemplateColumns: `70px repeat(${visibleBarbers.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="border-b p-3" />
              {visibleBarbers.map((barber) => (
                <div key={barber.id} className="border-b border-l p-3 text-sm font-semibold">
                  {barber.name}
                </div>
              ))}
              {HOURS.map((hour) => (
                <div key={hour} className="contents">
                  <div className="border-b p-3 text-xs text-muted-foreground">
                    {hour}:00
                  </div>
                  {visibleBarbers.map((barber) => (
                    <div
                      key={barber.id}
                      className="min-h-16 space-y-1 border-b border-l p-1.5"
                    >
                      {filteredList
                        .filter(
                          (appointment) =>
                            appointment.barber_id === barber.id &&
                            appointment.time.startsWith(hour),
                        )
                        .map((appointment) => (
                          <AppointmentCard key={appointment.id} appointment={appointment} />
                        ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 lg:hidden">
            {visibleBarbers.map((barber) => {
              const appointments = filteredList.filter((appointment) => appointment.barber_id === barber.id).sort((first, second) => first.time.localeCompare(second.time));
              const hours = HOURS.filter((hour) => appointments.some((appointment) => appointment.time.startsWith(hour)) || (Number(hour) >= 8 && Number(hour) <= 19));
              return (
                <section key={barber.id} className="panel overflow-hidden">
                  <header className="flex items-center gap-3 border-b px-4 py-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">{barber.name.slice(0, 1).toUpperCase()}</span>
                    <div><h4 className="font-semibold">{barber.name}</h4><p className="text-xs text-muted-foreground">{appointments.length} {appointments.length === 1 ? "agendamento" : "agendamentos"}</p></div>
                  </header>
                  <div className="grid grid-cols-[64px_minmax(0,1fr)]">
                    {appointments.length === 0 ? <p className="col-span-2 p-4 text-center text-sm text-muted-foreground">Sem atendimentos neste dia.</p> : hours.map((hour) => (
                      <div key={hour} className="contents">
                        <div className="min-h-[76px] border-b px-2 pt-3 text-xs text-muted-foreground">{hour}:00</div>
                        <div className="min-h-[76px] space-y-2 border-b border-l p-2">
                          {appointments.filter((appointment) => appointment.time.startsWith(hour)).map((appointment) => <AppointmentCard key={appointment.id} appointment={appointment} />)}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>>
        </>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        Selecione uma data passada para consultar os atendimentos anteriores. Clique em um
        agendamento para ver os detalhes e o histórico de alterações.
      </p>
    </>
  );
}


function AppointmentAuditDialog() {
  const [open, setOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => spParts(new Date().toISOString()).date);
  const getHistory = useServerFn(getAppointmentHistoryForDate);
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ["owner-appointment-history", selectedDate],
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
      return new Date(String(value)).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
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
                      timeZone: "America/Sao_Paulo",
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
