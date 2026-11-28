import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/barber/ui";
import { getBarberAvailability } from "@/lib/availability.functions";
import { getDailyBarberAvailability, saveDailyBarberAvailability } from "@/lib/daily-availability.functions";

export const Route = createFileRoute("/_authenticated/painel/disponibilidade")({
  head: () => ({ meta: [{ title: "Minha disponibilidade — BarberCircuit" }, { name: "description", content: "Configure os horários de cada profissional no calendário mensal." }] }),
  component: Availability,
});

type Period = { start_time: string; end_time: string };
type DailyRow = { id: string; available_date: string; is_available: boolean; intervals: Period[] };
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseDate = (s: string) => new Date(Number(s.slice(0,4)), Number(s.slice(5,7))-1, Number(s.slice(8,10)));
const field = "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";
const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const timeSlots = Array.from({ length: 48 }, (_, index) => {
  const minute = index * 30;
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
});
const slotGroups = [
  { label: "Madrugada", slots: timeSlots.slice(0, 12) },
  { label: "Manhã", slots: timeSlots.slice(12, 24) },
  { label: "Tarde", slots: timeSlots.slice(24, 36) },
  { label: "Noite", slots: timeSlots.slice(36, 48) },
];
function periodsToSlots(periods: Period[]) {
  return timeSlots.filter((slot) => {
    const start = Number(slot.slice(0, 2)) * 60 + Number(slot.slice(3, 5));
    return periods.some((period) => {
      const from = Number(period.start_time.slice(0, 2)) * 60 + Number(period.start_time.slice(3, 5));
      const to = Number(period.end_time.slice(0, 2)) * 60 + Number(period.end_time.slice(3, 5));
      return start >= from && start + 30 <= to;
    });
  });
}
function slotsToPeriods(selected: Set<string>): Period[] {
  const minutes = [...selected].sort().map((slot) => Number(slot.slice(0, 2)) * 60 + Number(slot.slice(3, 5)));
  const ranges: Period[] = [];
  for (const minute of minutes) {
    const last = ranges[ranges.length - 1];
    if (last) {
      const end = Number(last.end_time.slice(0, 2)) * 60 + Number(last.end_time.slice(3, 5));
      if (end === minute) {
        last.end_time = `${pad(Math.floor((minute + 30) / 60))}:${pad((minute + 30) % 60)}`;
        continue;
      }
    }
    ranges.push({
      start_time: `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`,
      end_time: `${pad(Math.floor((minute + 30) / 60))}:${pad((minute + 30) % 60)}`,
    });
  }
  return ranges;
}

function Availability() {
  const qc = useQueryClient();
  const [barberId, setBarberId] = useState("");
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [selectedDate, setSelectedDate] = useState(iso(new Date()));
  const [periods, setPeriods] = useState<Period[]>([]);
  const [message, setMessage] = useState("");
  const barberQuery = useQuery({ queryKey: ["barber-availability"], queryFn: () => getBarberAvailability() });
  const selectedBarber = barberId || barberQuery.data?.barbers[0]?.id || "";
  const from = iso(month);
  const monthEnd = new Date(month.getFullYear(), month.getMonth()+1, 0);
  const to = iso(monthEnd);
  const calendarQuery = useQuery({
    queryKey: ["daily-barber-availability", selectedBarber, from, to],
    queryFn: () => getDailyBarberAvailability({ data: { barber_id: selectedBarber, from, to } }),
    enabled: Boolean(selectedBarber),
  });
  const rows = (calendarQuery.data?.daily ?? []) as DailyRow[];
  const weekly = calendarQuery.data?.weekly ?? [];
  const blocks = calendarQuery.data?.blocks ?? [];

  useEffect(() => {
    if (!calendarQuery.data) return;
    const row = (calendarQuery.data.daily as DailyRow[]).find((item) => item.available_date === selectedDate);
    const weekday = parseDate(selectedDate).getDay();
    const defaults = calendarQuery.data.weekly.filter((item: any) => item.day_of_week === weekday)
      .map((item: any) => ({ start_time: String(item.start_time).slice(0,5), end_time: String(item.end_time).slice(0,5) }));
    setPeriods(row ? (row.intervals ?? []) : []);
  }, [calendarQuery.data, selectedDate]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["daily-barber-availability", selectedBarber] });
  const save = useMutation({
    mutationFn: () => saveDailyBarberAvailability({ data: {
      barber_id: selectedBarber, date: selectedDate, is_available: periods.length > 0,
      intervals: periods,
    } }),
    onSuccess: async () => { setMessage("Disponibilidade salva para este dia."); await refresh(); },
    onError: (e) => setMessage(e.message || "Não foi possível salvar."),
  });

  function chooseDate(date: string) {
    setSelectedDate(date);
    const row = rows.find((x) => x.available_date === date);
    const weekday = parseDate(date).getDay();
    const defaults = weekly.filter((x: any) => x.day_of_week === weekday)
      .map((x: any) => ({ start_time: String(x.start_time).slice(0,5), end_time: String(x.end_time).slice(0,5) }));
    setPeriods(row ? (row.intervals ?? []) : []);
    setMessage("");
  }

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay()+6)%7;
    const count = new Date(month.getFullYear(), month.getMonth()+1, 0).getDate();
    return [
      ...Array.from({length: offset}, (_,i) => ({ date: "", key: "empty-"+i })),
      ...Array.from({length: count}, (_,i) => {
        const d = new Date(month.getFullYear(), month.getMonth(), i+1);
        return { date: iso(d), key: iso(d) };
      }),
    ];
  }, [month]);
  const monthLabel = month.toLocaleDateString("pt-BR", {month:"long", year:"numeric"});
  const selectedLabel = parseDate(selectedDate).toLocaleDateString("pt-BR", {weekday:"long", day:"numeric", month:"long", year:"numeric"});
  const name = barberQuery.data?.barbers.find((b:any) => b.id === selectedBarber)?.name ?? "Profissional";

  return <>
    <PageHeader demo={false} title="Minha disponibilidade" subtitle="Toque em um dia para configurar quando o profissional atende." />
    {(barberQuery.isLoading || calendarQuery.isLoading) && <div className="panel p-5 text-sm text-muted-foreground">Carregando calendário...</div>}
    {(barberQuery.error || calendarQuery.error) && <div role="alert" className="panel p-5 text-sm text-destructive">Não foi possível carregar a disponibilidade. Atualize a página e tente novamente.</div>}
    {!barberQuery.isLoading && barberQuery.data && (barberQuery.data.barbers.length === 0
      ? <div className="panel p-8 text-center text-muted-foreground">Cadastre um profissional antes de configurar a disponibilidade.</div>
      : <>
        <section className="panel mb-4 space-y-3 p-4 sm:p-5">
          <label className="block text-sm font-medium">Profissional
            <select className={field+" mt-1"} value={selectedBarber} onChange={(e) => { setBarberId(e.target.value); setMessage(""); }} aria-label="Selecionar profissional">
              {barberQuery.data.barbers.map((b:any) => <option key={b.id} value={b.id}>{b.name}{b.active ? "" : " (inativo)"}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-emerald-500"/>Atendimento ativo</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-muted-foreground/40"/>Não atende</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-amber-500"/>Personalizado</span>
          </div>
        </section>

        <section className="panel mb-4 p-3 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => { const next = new Date(month.getFullYear(), month.getMonth()-1, 1); setMonth(next); setSelectedDate(iso(next)); setMessage(""); }}><ChevronLeft className="h-4 w-4"/></Button>
            <h2 className="flex items-center gap-2 text-base font-semibold capitalize"><CalendarDays className="h-5 w-5 text-primary"/>{monthLabel}</h2>
            <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => { const next = new Date(month.getFullYear(), month.getMonth()+1, 1); setMonth(next); setSelectedDate(iso(next)); setMessage(""); }}><ChevronRight className="h-4 w-4"/></Button>
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {weekdays.map((day) => <div key={day} className="py-2 text-center text-xs font-semibold text-muted-foreground">{day}</div>)}
            {cells.map((cell) => {
              if (!cell.date) return <div key={cell.key}/>;
              const row = rows.find((x) => x.available_date === cell.date);
              const weekday = parseDate(cell.date).getDay();
              const active = row ? row.is_available : weekly.length ? weekly.some((x: any) => x.day_of_week === weekday) : true;
              const custom = Boolean(row);
              const chosen = selectedDate === cell.date;
              return <button key={cell.key} type="button" onClick={() => chooseDate(cell.date)}
                className={`relative flex min-h-12 flex-col items-center justify-center rounded-xl border p-1 text-sm transition sm:min-h-16 ${chosen ? "border-primary bg-primary/10 ring-2 ring-primary/20" : "border-border hover:bg-accent"}`}
                aria-pressed={chosen} aria-label={`${cell.date} ${active ? "com atendimento" : "sem atendimento"}`}>
                <span className="font-medium">{parseDate(cell.date).getDate()}</span>
                <span className={`mt-1 h-2 w-2 rounded-full ${active ? custom ? "bg-amber-500" : "bg-emerald-500" : "bg-muted-foreground/40"}`}/>
              </button>;
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Dias sem configuração seguem os horários semanais existentes; se não houver expediente semanal cadastrado, permanecem livres como na agenda atual.</p>
        </section>

        <section className="panel space-y-4 p-4 sm:p-5">
          <div>
            <h2 className="font-display text-xl capitalize">{selectedLabel}</h2>
            <p className="mt-1 text-sm text-muted-foreground">Escolha os horários de {name}. Cada balão representa 30 minutos.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-full bg-primary"/>Selecionado · disponível</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-full border border-border"/>Não selecionado · indisponível</span>
          </div>
          <div className="space-y-4">
            {slotGroups.map((group) => <div key={group.label} className="space-y-2">
              <h3 className="text-sm font-semibold">{group.label}</h3>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                {group.slots.map((slot) => {
                  const active = periodsToSlots(periods).includes(slot);
                  return <button key={slot} type="button" aria-pressed={active}
                    onClick={() => setPeriods((old) => {
                      const next = new Set(periodsToSlots(old));
                      if (next.has(slot)) next.delete(slot); else next.add(slot);
                      return slotsToPeriods(next);
                    })}
                    className={`rounded-full border px-2 py-2.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${active ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-background text-foreground hover:border-primary/60 hover:bg-accent"}`}>
                    {slot}
                  </button>;
                })}
              </div>
            </div>)}
          </div>
          <div className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
            {periodsToSlots(periods).length > 0
              ? `${periodsToSlots(periods).length} horários selecionados. Somente esses períodos poderão receber novos agendamentos.`
              : "Nenhum horário selecionado: este dia ficará totalmente indisponível depois de salvar."}
            <span className="mt-1 block text-xs">Agendamentos já existentes serão preservados. Se algum ficar fora dos horários escolhidos, o sistema pedirá que você ajuste a seleção antes de salvar.</span>
          </div>
          {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
          <div className="flex justify-end"><Button onClick={() => save.mutate()} disabled={save.isPending || !selectedBarber}>{save.isPending ? "Salvando..." : <><Save className="mr-2 h-4 w-4"/>Salvar este dia</>}</Button></div>
        </section>

        {blocks.length>0 && <section className="panel mt-4 p-4 sm:p-5"><h3 className="font-semibold">Bloqueios existentes</h3><div className="mt-3 space-y-2">{blocks.map((b:any)=><div key={b.id} className="rounded-lg bg-secondary p-3 text-sm">{new Date(b.starts_at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} – {new Date(b.ends_at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"})}{b.reason ? " · "+b.reason : ""}</div>)}</div></section>}
      </>)}
  </>;
}
