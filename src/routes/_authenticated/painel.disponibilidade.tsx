/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase generated client/context is dynamically typed in this module. */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CalendarDays, ChevronLeft, ChevronRight, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/barber/ui";
import { validateWorkingPeriods } from "@/lib/working-shifts";
import {
  createBarberTimeBlock,
  getBarberTimeBlockConflicts,
  deleteBarberTimeBlock,
  getBarberAvailability,
  saveBarberDailyAvailability,
  resetBarberDailyAvailability,
} from "@/lib/availability.functions";

export const Route = createFileRoute("/_authenticated/painel/disponibilidade")({
  head: () => ({ meta: [{ title: "Disponibilidade — BarberCircuit" }, { name: "description", content: "Configure a disponibilidade de cada data no calendário mensal." }, { property: "og:title", content: "Disponibilidade — BarberCircuit" }, { property: "og:description", content: "Configure a disponibilidade de cada data no calendário mensal." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Availability,
});

type Period = { start_time: string; end_time: string };
type DailyRow = { id: string; barber_id: string; available_date: string; is_available: boolean; intervals: Period[] };
type BlockForm = { date: string; end_date: string; all_day: boolean; start_time: string; end_time: string; reason: string };
const field = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";
const today = (timezone = "America/Sao_Paulo") => new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const emptyBlock = (timezone = "America/Sao_Paulo"): BlockForm => ({ date: today(timezone), end_date: today(timezone), all_day: false, start_time: "12:00", end_time: "13:00", reason: "" });
const dateKey = (date: Date) => [date.getUTCFullYear(), String(date.getUTCMonth() + 1).padStart(2, "0"), String(date.getUTCDate()).padStart(2, "0")].join("-");
const parseDate = (value: string) => new Date(`${value}T12:00:00Z`);
const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const monthName = (date: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" }).format(date);
const addDays = (value: string, days: number) => { const [year, month, day] = value.split("-").map(Number); return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10); };
const localDateKey = (value: string, timezone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const localTime = (value: string, timezone: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
function blockTouchesDate(block: { starts_at: string; ends_at: string }, date: string, timezone: string) {
  const startDate = localDateKey(block.starts_at, timezone);
  const endDate = localDateKey(block.ends_at, timezone);
  const endTime = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(block.ends_at));
  const lastDate = endTime === "00:00" ? addDays(endDate, -1) : endDate;
  return date >= startDate && date <= lastDate;
}
const addMinutes = (time: string, amount: number) => {
  const [h, m] = time.split(":").map(Number);
  const total = Math.min(1439, h! * 60 + m! + amount);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

function Availability() {
  const qc = useQueryClient();
  const [barberId, setBarberId] = useState("");
  const [month, setMonth] = useState(() => { const d = parseDate(today()); d.setUTCDate(1); return d; });
  const [selectedDate, setSelectedDate] = useState(today());
  const [periods, setPeriods] = useState<Period[]>([]);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [block, setBlock] = useState<BlockForm>(emptyBlock);
  const [blockConflicts, setBlockConflicts] = useState<Array<{ id: string; starts_at: string; ends_at: string; customer_name: string; service_name: string }>>([]);
  function updateBlock(patch: Partial<BlockForm>) {
    setBlock(current => ({ ...current, ...patch }));
    setBlockConflicts([]);
    setNotice("");
  }
  const query = useQuery({ queryKey: ["barber-availability"], queryFn: () => getBarberAvailability() });
  const timezone = query.data?.timezone || "America/Sao_Paulo";
  useEffect(() => {
    const current = today(timezone);
    const first = parseDate(current); first.setUTCDate(1);
    setSelectedDate(current); setMonth(first); setBlock(emptyBlock(timezone));
  }, [timezone]);
  const selectedBarber = barberId || query.data?.barbers[0]?.id || "";
  const dailyRows = (query.data?.daily ?? []) as DailyRow[];
  const dailyMap = useMemo(() => new Map(dailyRows.filter(row => row.barber_id === selectedBarber).map(row => [row.available_date, row])), [dailyRows, selectedBarber]);
  const selectedRow = dailyMap.get(selectedDate);
  const selectedStatus = !selectedRow ? "pending" : selectedRow.is_available ? "available" : "off";
  const selectedLabel = parseDate(selectedDate).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "long", day: "2-digit", month: "long" });
  const daysInMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
  const calendarStart = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1, 12));
  calendarStart.setUTCDate(1 - calendarStart.getUTCDay());
  const calendarCells = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(calendarStart);
    day.setUTCDate(calendarStart.getUTCDate() + index);
    return day;
  });
  const monthEnd = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));
  const monthStartKey = dateKey(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1, 12)));
  const monthEndKey = dateKey(monthEnd);
  const monthRows = dailyRows.filter(row => row.barber_id === selectedBarber && row.available_date >= monthStartKey && row.available_date <= monthEndKey);
  const availableCount = monthRows.filter(row => row.is_available).length;
  const offCount = monthRows.filter(row => !row.is_available).length;
  const pendingCount = daysInMonth - monthRows.length;
  const errors = validateWorkingPeriods(periods);
  const blocks = (query.data?.blocks ?? []).filter((item: any) => item.barber_id === selectedBarber);
  const selectedDateBlocks = blocks.filter((item: any) => blockTouchesDate(item, selectedDate, timezone));

  const saveDay = useMutation({
    mutationFn: (isAvailable: boolean) => saveBarberDailyAvailability({ data: {
      barber_id: selectedBarber, available_date: selectedDate, is_available: isAvailable,
      intervals: isAvailable ? periods : [],
    } }),
    onSuccess: async (_, isAvailable) => {
      setNotice(isAvailable ? "Disponibilidade do dia salva." : "Dia marcado como folga.");
      setEditing(false);
      await qc.invalidateQueries({ queryKey: ["barber-availability"] });
    },
    onError: (error) => setNotice(error.message || "Não foi possível salvar este dia."),
  });
  const addBlock = useMutation({
    mutationFn: () => createBarberTimeBlock({ data: { ...block, barber_id: selectedBarber } }),
    onSuccess: async () => { setNotice("Bloqueio cadastrado."); setBlock(emptyBlock(timezone)); setBlockConflicts([]); await qc.invalidateQueries({ queryKey: ["barber-availability"] }); },
    onError: (error) => setNotice(error.message || "Não foi possível cadastrar o bloqueio."),
  });
  const checkBlockConflicts = useMutation({
    mutationFn: () => getBarberTimeBlockConflicts({ data: { ...block, barber_id: selectedBarber } }),
    onSuccess: (conflicts) => {
      setNotice("");
      if (conflicts.length > 0) {
        setBlockConflicts(conflicts);
        return;
      }
      setBlockConflicts([]);
      addBlock.mutate();
    },
    onError: (error) => setNotice(error.message || "Não foi possível verificar os agendamentos existentes."),
  });
  const removeBlock = useMutation({
    mutationFn: (id: string) => deleteBarberTimeBlock({ data: { id } }),
    onSuccess: async () => { setNotice("Bloqueio removido."); await qc.invalidateQueries({ queryKey: ["barber-availability"] }); },
    onError: (error) => setNotice(error.message || "Não foi possível remover o bloqueio."),
  });

  const resetDay = useMutation({
    mutationFn: () => resetBarberDailyAvailability({ data: {
      barber_id: selectedBarber,
      available_date: selectedDate,
    } }),
    onSuccess: async () => {
      setNotice("Configuração do dia desfeita. A data voltou para pendente.");
      setEditing(false);
      setPeriods([]);
      await qc.invalidateQueries({ queryKey: ["barber-availability"] });
    },
    onError: (error) => setNotice(error.message || "Não foi possível desfazer a configuração deste dia."),
  });

  function chooseDate(date: string) {
    const parsed = parseDate(date);
    setMonth(new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), 1, 12)));
    setSelectedDate(date);
    const row = dailyMap.get(date);
    setPeriods(row?.is_available ? (row.intervals ?? []).map(p => ({ start_time: p.start_time.slice(0, 5), end_time: p.end_time.slice(0, 5) })) : []);
    setEditing(false);
    setNotice("");
  }
  function moveCalendarMonth(amount: number) {
    const next = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + amount, 1, 12));
    chooseDate(dateKey(next));
  }
  function updatePeriod(index: number, key: keyof Period, value: string) {
    setPeriods(current => current.map((period, i) => i === index ? { ...period, [key]: value } : period));
  }
  function addPeriod() {
    const last = periods[periods.length - 1];
    const start = last ? addMinutes(last.end_time, 60) : "09:00";
    const end = addMinutes(start, 240);
    if (start < end && periods.length < 12) setPeriods(current => [...current, { start_time: start, end_time: end }].sort((a,b) => a.start_time.localeCompare(b.start_time)));
  }

  return <div className="space-y-5">
    <PageHeader demo={false} title="Minha disponibilidade" subtitle="Selecione cada data do mês e configure individualmente os horários em que você vai trabalhar." />
    {(query.isLoading || !query.data) && !query.isError && <div className="panel p-5 text-sm text-muted-foreground">Carregando calendário e profissionais...</div>}
    {query.isError && <div role="alert" className="panel p-5 text-sm text-destructive">Não foi possível carregar a disponibilidade. Atualize a página e tente novamente.</div>}
    {query.data && (query.data.barbers.length === 0 ? <div className="panel p-8 text-center text-muted-foreground">Cadastre um profissional antes de configurar a disponibilidade.</div> : <>
      <section className="panel space-y-4 p-4 sm:p-5">
        <label className="block space-y-1.5 text-sm font-medium">Profissional
          <select className={field} value={selectedBarber} onChange={event => { setBarberId(event.target.value); setEditing(false); setNotice(""); }}>
            {query.data.barbers.map((barber: any) => <option key={barber.id} value={barber.id}>{barber.name}{barber.active ? "" : " (inativo)"}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-emerald-500/15 bg-emerald-500/[0.04] p-3"><p className="text-[11px] font-medium tracking-wide text-muted-foreground">Disponíveis</p><p className="mt-1 text-xl font-semibold tabular-nums text-emerald-300">{availableCount}</p></div>
          <div className="rounded-lg border border-rose-500/15 bg-rose-500/[0.04] p-3"><p className="text-[11px] font-medium tracking-wide text-muted-foreground">Folgas</p><p className="mt-1 text-xl font-semibold tabular-nums text-rose-300">{offCount}</p></div>
          <div className="rounded-lg border border-amber-500/15 bg-amber-500/[0.04] p-3"><p className="text-[11px] font-medium tracking-wide text-muted-foreground">Pendentes</p><p className="mt-1 text-xl font-semibold tabular-nums text-amber-300">{pendingCount}</p></div>
        </div>
        <div className="rounded-lg border p-3">
          <div className="mb-3 flex items-center justify-between gap-2">
            <Button type="button" size="icon" variant="ghost" onClick={() => moveCalendarMonth(-1)} aria-label="Mês anterior"><ChevronLeft /></Button>
            <h3 className="font-display text-lg capitalize">{monthName(month)}</h3>
            <Button type="button" size="icon" variant="ghost" onClick={() => moveCalendarMonth(1)} aria-label="Próximo mês"><ChevronRight /></Button>
          </div>
          <div className="grid grid-cols-7 gap-1">
            {weekdays.map(day => <div key={day} className="py-1 text-center text-xs text-muted-foreground">{day}</div>)}
            {calendarCells.map(day => {
              const date = dateKey(day);
              const row = dailyMap.get(date);
              const status = !row ? "pending" : row.is_available ? "available" : "off";
              const selected = selectedDate === date;
              const inMonth = day.getUTCMonth() === month.getUTCMonth();
              const dayBlockCount = blocks.filter((item: any) => blockTouchesDate(item, date, timezone)).length;
              const statusColor = status === "available"
                ? "border-emerald-500/30 bg-emerald-500/20 text-emerald-800 hover:bg-emerald-500/30 dark:text-emerald-200"
                : status === "off"
                  ? "border-rose-500/30 bg-rose-500/20 text-rose-800 hover:bg-rose-500/30 dark:text-rose-200"
                  : "";
              return <button key={date} type="button" onClick={() => chooseDate(date)} aria-pressed={selected} aria-label={`${day.getUTCDate()} de ${monthName(day)}: ${status === "available" ? "disponível" : status === "off" ? "folga" : "pendente"}${dayBlockCount ? `, ${dayBlockCount} bloqueio(s) pontual(is)` : ""}`}
                className={`min-h-14 rounded-md border px-1 py-1 text-sm font-medium transition-colors ${selected ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : `${statusColor} ${!inMonth ? "opacity-40" : ""} ${dayBlockCount > 0 ? "ring-2 ring-inset ring-primary" : ""}`}`}>
                <span className="block">{day.getUTCDate()}</span>
              </button>;
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Selecione um dia para configurar a disponibilidade.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => chooseDate(today(timezone))}>Hoje</Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border/60 pt-3 text-[11px] text-muted-foreground sm:text-xs">
          <span className="inline-flex items-center gap-2"><i className="h-3 w-3 rounded-sm border border-emerald-500/30 bg-emerald-500/20"/>Disponível</span>
          <span className="inline-flex items-center gap-2"><i className="h-3 w-3 rounded-sm border border-rose-500/30 bg-rose-500/20"/>Folga</span>
          <span className="inline-flex items-center gap-2"><i className="h-3 w-3 rounded-sm border border-border bg-transparent"/>Pendente</span>
          <span className="inline-flex items-center gap-2"><i className="h-3 w-3 rounded-sm border-2 border-primary"/>Com bloqueio</span>
        </div>
      </section>

      <section className="panel space-y-4 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-primary/10 p-2 text-primary"><CalendarDays className="h-5 w-5"/></div>
          <div className="min-w-0 flex-1"><h2 className="font-display text-xl font-semibold capitalize">{selectedLabel}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{selectedStatus === "available" ? "Dia configurado para receber agendamentos." : selectedStatus === "off" ? "Dia marcado como folga e indisponível." : "Este dia ainda não foi configurado e não recebe agendamentos."}</p>
          </div>
          <span className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${selectedStatus === "available" ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300" : selectedStatus === "off" ? "border-rose-500/20 bg-rose-500/10 text-rose-300" : "border-amber-500/20 bg-amber-500/10 text-amber-300"}`}>{selectedStatus === "available" ? "Disponível" : selectedStatus === "off" ? "Folga" : "Pendente"}</span>
        </div>
        {selectedDateBlocks.length > 0 && <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
          <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Bloqueios desta data</h3><span className="rounded-full bg-amber-500/10 px-2 py-1 text-xs font-semibold text-amber-700">{selectedDateBlocks.length}</span></div>
          {selectedDateBlocks.map((item: any) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border bg-background p-3">
            <div className="min-w-0"><p className="text-sm font-medium">{localDateKey(item.starts_at, timezone) !== localDateKey(item.ends_at, timezone) || localTime(item.starts_at, timezone) === "00:00" && localTime(item.ends_at, timezone) === "00:00" ? "Dia inteiro / vários dias" : `${localTime(item.starts_at, timezone)} – ${localTime(item.ends_at, timezone)}`}</p><p className="text-xs text-muted-foreground">{item.reason || "Bloqueio sem descrição"}</p></div>
            <Button type="button" size="icon" variant="ghost" aria-label="Remover bloqueio desta data" disabled={removeBlock.isPending} onClick={() => removeBlock.mutate(item.id)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
          </div>)}
        </div>}
        {selectedStatus === "available" && !editing && <div className="space-y-2">
          {(selectedRow?.intervals ?? []).map((period, index) => <div key={index} className="flex items-center justify-between rounded-lg border p-3 text-sm"><span className="font-medium">Turno {index + 1}</span><span className="tabular-nums">{period.start_time.slice(0,5)} – {period.end_time.slice(0,5)}</span></div>)}
          <Button type="button" variant="outline" className="w-full" onClick={() => { setPeriods((selectedRow?.intervals ?? []).map(p => ({ start_time: p.start_time.slice(0,5), end_time: p.end_time.slice(0,5) }))); setEditing(true); }}>Editar horários</Button>
        </div>}
        {selectedStatus !== "available" && !editing && <Button type="button" className="w-full" onClick={() => { setPeriods([{ start_time: "09:00", end_time: "18:00" }]); setEditing(true); }}>Configurar este dia</Button>}
        {(selectedRow || selectedDateBlocks.length > 0) && !editing && <Button type="button" variant="outline" className="w-full border-destructive/40 text-destructive hover:bg-destructive/5" disabled={resetDay.isPending} onClick={() => setConfirmResetOpen(true)}>{resetDay.isPending ? "Desfazendo configuração..." : "Desfazer configuração do dia"}</Button>}
        {confirmResetOpen && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4" role="presentation">
          <section role="alertdialog" aria-modal="true" aria-labelledby="reset-day-title" aria-describedby="reset-day-description" className="w-full max-w-md rounded-2xl border bg-background p-5 shadow-2xl">
            <div className="mb-4 flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 id="reset-day-title" className="text-lg font-semibold">Desfazer configuração do dia?</h2>
                <p id="reset-day-description" className="mt-2 text-sm text-muted-foreground">Deseja realmente desfazer a configuração de <strong className="capitalize">{selectedLabel}</strong>? O dia voltará para pendente e os bloqueios pontuais desta data serão removidos. Trechos de bloqueios que ultrapassam esta data serão preservados.</p>
              </div>
              <Button type="button" size="icon" variant="ghost" aria-label="Fechar confirmação" onClick={() => setConfirmResetOpen(false)}><X className="h-5 w-5"/></Button>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setConfirmResetOpen(false)}>Cancelar</Button>
              <Button type="button" variant="destructive" disabled={resetDay.isPending} onClick={() => { setConfirmResetOpen(false); resetDay.mutate(); }}>{resetDay.isPending ? "Desfazendo..." : "Confirmar"}</Button>
            </div>
          </section>
        </div>}
        {editing && <div className="space-y-3">
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-muted-foreground">Informe cada turno. Os espaços entre turnos serão pausas automáticas e não receberão agendamentos.</div>
          {periods.map((period, index) => <div key={index} className="rounded-lg border p-3">
            <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-muted-foreground">TURNO {index + 1}</span><button type="button" className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-destructive hover:bg-destructive/10" onClick={() => setPeriods(current => current.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4"/>Remover</button></div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-muted-foreground">Início<input className={field} type="time" step="60" value={period.start_time} onChange={event => updatePeriod(index, "start_time", event.target.value)}/></label>
              <label className="space-y-1 text-xs text-muted-foreground">Fim<input className={field} type="time" step="60" value={period.end_time} onChange={event => updatePeriod(index, "end_time", event.target.value)}/></label>
            </div>
          </div>)}
          <Button type="button" variant="outline" className="w-full" onClick={addPeriod} disabled={periods.length >= 12}><Plus className="mr-2 h-4 w-4"/>Adicionar turno</Button>
          {errors && <p role="alert" className="text-xs text-destructive">{errors}</p>}
          <Button type="button" className="w-full" disabled={saveDay.isPending || !!errors || periods.length === 0 || !selectedBarber} onClick={() => saveDay.mutate(true)}><Save className="mr-2 h-4 w-4"/>{saveDay.isPending ? "Salvando..." : "Salvar disponibilidade"}</Button>
          <Button type="button" variant="outline" className="w-full text-red-600" disabled={saveDay.isPending} onClick={() => saveDay.mutate(false)}>Marcar como folga</Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => { setEditing(false); setPeriods(selectedRow?.is_available ? selectedRow.intervals : []); }}>Cancelar edição</Button>
        </div>}
        {notice && <p role="status" className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm">{notice}</p>}
      </section>

      <section className="panel space-y-4 p-4 sm:p-5">
        <div className="flex items-start gap-3"><div className="rounded-lg bg-primary/10 p-2 text-primary"><Ban className="h-5 w-5"/></div><div><h2 className="font-display text-xl font-semibold">Bloqueios pontuais</h2><p className="mt-1 text-sm text-muted-foreground">Use para compromissos ou pausas excepcionais em dias já configurados.</p></div></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-xs text-muted-foreground">Data inicial<input className={field} type="date" value={block.date} onChange={event => updateBlock({ date: event.target.value, end_date: event.target.value })}/></label>
          {block.all_day ? <label className="space-y-1.5 text-xs text-muted-foreground">Data final<input className={field} type="date" min={block.date} value={block.end_date} onChange={event => updateBlock({ end_date: event.target.value })}/></label> : <div className="grid grid-cols-2 gap-2"><label className="space-y-1.5 text-xs text-muted-foreground">Início<input className={field} type="time" step="60" value={block.start_time} onChange={event => updateBlock({ start_time: event.target.value })}/></label><label className="space-y-1.5 text-xs text-muted-foreground">Fim<input className={field} type="time" step="60" value={block.end_time} onChange={event => updateBlock({ end_time: event.target.value })}/></label></div>}
        </div>
        <label className="flex min-h-10 items-center gap-3 rounded-lg border px-3 text-sm"><input type="checkbox" checked={block.all_day} onChange={event => updateBlock({ all_day: event.target.checked, end_date: block.date })} className="h-4 w-4"/>Dia inteiro / vários dias</label>
        <label className="block space-y-1.5 text-xs text-muted-foreground">Motivo (opcional)<input className={field} maxLength={160} placeholder="Ex.: compromisso, reunião..." value={block.reason} onChange={event => updateBlock({ reason: event.target.value })}/></label>
        <Button className="w-full sm:w-auto" onClick={() => { setNotice(""); checkBlockConflicts.mutate(); }} disabled={checkBlockConflicts.isPending || addBlock.isPending || !selectedBarber || !block.date || (block.all_day ? block.end_date < block.date : block.start_time >= block.end_time)}><Plus className="mr-2 h-4 w-4"/>{checkBlockConflicts.isPending ? "Verificando agendamentos..." : addBlock.isPending ? "Salvando..." : "Adicionar bloqueio"}</Button>
        {blockConflicts.length > 0 && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" role="presentation">
          <section role="alertdialog" aria-modal="true" aria-labelledby="block-conflict-title" aria-describedby="block-conflict-description" className="w-full max-w-lg max-h-[85dvh] overflow-y-auto rounded-2xl border border-amber-500/40 bg-background p-5 shadow-2xl">
            <div className="mb-4 flex items-start gap-3">
              <div className="min-w-0 flex-1"><h2 id="block-conflict-title" className="text-lg font-semibold text-amber-900 dark:text-amber-200">Não é possível criar este bloqueio</h2>
                <p id="block-conflict-description" className="mt-2 text-sm text-muted-foreground">Já existem {blockConflicts.length} agendamento(s) marcados neste período. Para evitar conflitos com seus clientes, resolva os atendimentos abaixo antes de bloquear esse horário.</p></div>
              <Button type="button" size="icon" variant="ghost" aria-label="Fechar aviso" onClick={() => setBlockConflicts([])}><X className="h-5 w-5"/></Button>
            </div>
            <ul className="mb-4 space-y-2">
              {blockConflicts.map(appointment => <li key={appointment.id} className="rounded-lg border border-amber-500/20 bg-muted/40 p-3 text-sm">
                <p className="font-medium">{appointment.customer_name}</p>
                <p className="text-muted-foreground">{appointment.service_name}</p>
                <p className="mt-1 tabular-nums">{new Date(appointment.starts_at).toLocaleString("pt-BR", { timeZone: timezone, dateStyle: "short", timeStyle: "short" })} – {new Date(appointment.ends_at).toLocaleTimeString("pt-BR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" })}</p>
              </li>)}
            </ul>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setBlockConflicts([])}>Fechar</Button>
              <a href="/painel/agendamentos" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Abrir agenda</a>
            </div>
          </section>
        </div>}
        <div className="space-y-2"><h3 className="text-sm font-semibold">Bloqueios cadastrados</h3>
          {blocks.length === 0 ? <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">Nenhum bloqueio futuro cadastrado.</p> : blocks.map((item: any) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border p-3"><div className="min-w-0"><p className="text-sm font-medium">{new Date(item.starts_at).toLocaleString("pt-BR", { timeZone: timezone })} – {new Date(item.ends_at).toLocaleString("pt-BR", { timeZone: timezone })}</p><p className="text-xs text-muted-foreground">{item.reason || "Bloqueio sem descrição"}</p></div><Button type="button" size="icon" variant="ghost" aria-label="Remover bloqueio" disabled={removeBlock.isPending} onClick={() => removeBlock.mutate(item.id)}><Trash2 className="h-4 w-4 text-destructive"/></Button></div>)}
        </div>
        <p className="text-xs text-muted-foreground">Os bloqueios não apagam agendamentos. Se já existir atendimento no período, o sistema impede o cadastro.</p>
      </section>
    </>)}
  </div>;
}
