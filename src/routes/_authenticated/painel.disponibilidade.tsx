import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CalendarClock, Check, Clock3, Copy, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/barber/ui";
import {
  createBarberTimeBlock,
  deleteBarberTimeBlock,
  getBarberAvailability,
  saveBarberWeeklyHours,
} from "@/lib/availability.functions";

export const Route = createFileRoute("/_authenticated/painel/disponibilidade")({
  head: () => ({ meta: [{ title: "Disponibilidade — BarberCircuit" }, { name: "description", content: "Configure os turnos semanais e bloqueios dos profissionais." }] }),
  component: Availability,
});

type Period = { start_time: string; end_time: string };
type DaySchedule = Record<number, Period[]>;
type BlockForm = { date: string; end_date: string; all_day: boolean; start_time: string; end_time: string; reason: string };
const days = [
  { value: 1, label: "Segunda-feira", short: "Seg" },
  { value: 2, label: "Terça-feira", short: "Ter" },
  { value: 3, label: "Quarta-feira", short: "Qua" },
  { value: 4, label: "Quinta-feira", short: "Qui" },
  { value: 5, label: "Sexta-feira", short: "Sex" },
  { value: 6, label: "Sábado", short: "Sáb" },
  { value: 0, label: "Domingo", short: "Dom" },
];
const field = "h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";
const today = () => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return parts;
};
const emptyBlock = (): BlockForm => ({ date: today(), end_date: today(), all_day: false, start_time: "12:00", end_time: "13:00", reason: "" });
function buildSchedule(hours: any[] = []): DaySchedule {
  const result: DaySchedule = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  for (const row of hours) result[row.day_of_week] = [...(result[row.day_of_week] ?? []), {
    start_time: String(row.start_time).slice(0, 5), end_time: String(row.end_time).slice(0, 5),
  }];
  for (const day of days) result[day.value].sort((a, b) => a.start_time.localeCompare(b.start_time));
  return result;
}
function addMinutes(time: string, amount: number) {
  const [hours, minutes] = time.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, hours! * 60 + minutes! + amount);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function Availability() {
  const qc = useQueryClient();
  const [barberId, setBarberId] = useState("");
  const [schedule, setSchedule] = useState<DaySchedule>(() => buildSchedule());
  const [copySource, setCopySource] = useState("1");
  const [copyTargets, setCopyTargets] = useState<number[]>([]);
  const [notice, setNotice] = useState("");
  const [block, setBlock] = useState<BlockForm>(emptyBlock);
  const query = useQuery({ queryKey: ["barber-availability"], queryFn: () => getBarberAvailability() });
  const selectedBarber = barberId || query.data?.barbers[0]?.id || "";
  const selectedName = query.data?.barbers.find((barber: any) => barber.id === selectedBarber)?.name ?? "Profissional";

  useEffect(() => {
    if (!query.data) return;
    setSchedule(buildSchedule(query.data.hours.filter((row: any) => row.barber_id === selectedBarber)));
  }, [query.data, selectedBarber]);

  const errors = useMemo(() => Object.fromEntries(days.map((day) => [day.value, validateWorkingPeriods(schedule[day.value] ?? [])])), [schedule]);
  const hasErrors = Object.values(errors).some(Boolean);
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ["barber-availability"] }); };
  const save = useMutation({
    mutationFn: () => saveBarberWeeklyHours({ data: {
      barber_id: selectedBarber,
      days: days.map((day) => ({ day_of_week: day.value, intervals: schedule[day.value] ?? [] })),
    } }),
    onSuccess: async () => { setNotice("Escala semanal salva com sucesso."); await refresh(); },
    onError: (error) => setNotice(error.message || "Não foi possível salvar a escala."),
  });
  const addBlock = useMutation({
    mutationFn: () => createBarberTimeBlock({ data: { ...block, barber_id: selectedBarber } }),
    onSuccess: async () => { setNotice("Bloqueio cadastrado."); setBlock(emptyBlock()); await refresh(); },
    onError: (error) => setNotice(error.message || "Não foi possível cadastrar o bloqueio."),
  });
  const removeBlock = useMutation({
    mutationFn: (id: string) => deleteBarberTimeBlock({ data: { id } }),
    onSuccess: async () => { setNotice("Bloqueio removido."); await refresh(); },
    onError: (error) => setNotice(error.message || "Não foi possível remover o bloqueio."),
  });

  function updateDay(day: number, periods: Period[]) {
    setSchedule((current) => ({ ...current, [day]: periods }));
    setNotice("");
  }
  function toggleDay(day: number) {
    const current = schedule[day] ?? [];
    updateDay(day, current.length ? [] : [{ start_time: "09:00", end_time: "18:00" }]);
  }
  function addShift(day: number) {
    const current = [...(schedule[day] ?? [])];
    const last = current[current.length - 1];
    const start = last ? addMinutes(last.end_time, 60) : "09:00";
    const end = addMinutes(start, 240);
    if (start >= end || current.length >= 12) return;
    updateDay(day, [...current, { start_time: start, end_time: end }].sort((a, b) => a.start_time.localeCompare(b.start_time)));
  }
  function copySchedule() {
    const source = schedule[Number(copySource)] ?? [];
    if (!copyTargets.length) { setNotice("Selecione pelo menos um dia para receber a cópia."); return; }
    setSchedule((current) => {
      const next = { ...current };
      for (const target of copyTargets) next[target] = source.map((period) => ({ ...period }));
      return next;
    });
    setNotice("Configuração copiada. Toque em salvar para aplicar os dias selecionados.");
  }
  const activeDays = days.filter((day) => (schedule[day.value] ?? []).length > 0).length;
  const blocks = (query.data?.blocks ?? []).filter((item: any) => item.barber_id === selectedBarber);

  return (
    <div className="space-y-5">
      <PageHeader demo={false} title="Disponibilidade" subtitle="Defina os turnos em que cada profissional trabalha. O sistema calcula os horários dos clientes automaticamente." />
      {(query.isLoading || !query.data) && !query.isError && <div className="panel p-5 text-sm text-muted-foreground">Carregando profissionais e escalas...</div>}
      {query.isError && <div role="alert" className="panel p-5 text-sm text-destructive">Não foi possível carregar a disponibilidade. Atualize a página e tente novamente.</div>}
      {query.data && (query.data.barbers.length === 0
        ? <div className="panel p-8 text-center text-muted-foreground">Cadastre um profissional antes de configurar a disponibilidade.</div>
        : <>
          <section className="panel space-y-4 p-4 sm:p-5">
            <label className="block space-y-1.5 text-sm font-medium">Profissional
              <select className={field} value={selectedBarber} onChange={(event) => { setBarberId(event.target.value); setNotice(""); }}>
                {query.data.barbers.map((barber: any) => <option key={barber.id} value={barber.id}>{barber.name}{barber.active ? "" : " (inativo)"}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border p-3"><p className="text-xs text-muted-foreground">Dias ativos</p><p className="mt-1 text-xl font-semibold tabular-nums">{activeDays}/7</p></div>
              <div className="rounded-xl border p-3"><p className="text-xs text-muted-foreground">Turnos</p><p className="mt-1 text-xl font-semibold tabular-nums">{Object.values(schedule).reduce((sum, periods) => sum + periods.length, 0)}</p></div>
              <div className="rounded-xl border p-3"><p className="text-xs text-muted-foreground">Intervalo</p><p className="mt-1 text-xl font-semibold tabular-nums">5 min</p></div>
            </div>
          </section>

          <section className="panel space-y-4 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-primary/10 p-2 text-primary"><CalendarClock className="h-5 w-5"/></div>
              <div><h2 className="font-display text-xl">Escala semanal</h2><p className="mt-1 text-sm text-muted-foreground">Ative os dias de trabalho e informe os horários de cada turno. Os intervalos entre turnos são considerados pausas.</p></div>
            </div>

            <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
              <div className="flex items-center gap-2 font-medium"><Clock3 className="h-4 w-4 text-primary"/>Como funciona a pausa</div>
              <p className="mt-1 text-muted-foreground">Exemplo: turno 09:00–12:00 e turno 13:00–19:00. O período das 12:00 às 13:00 fica automaticamente reservado como pausa, sem precisar cadastrar horários de clientes.</p>
            </div>

            <div className="space-y-3">
              {days.map((day) => {
                const periods = schedule[day.value] ?? [];
                const error = errors[day.value] as string;
                const active = periods.length > 0;
                return <article key={day.value} className={`rounded-2xl border p-3 sm:p-4 ${active ? "border-primary/40 bg-primary/[0.035]" : "border-border bg-card"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button type="button" role="switch" aria-checked={active} aria-label={`Ativar ${day.label}`} onClick={() => toggleDay(day.value)}
                        className={`relative h-7 w-12 rounded-full transition ${active ? "bg-primary" : "bg-muted"}`}>
                        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${active ? "left-6" : "left-1"}`}/>
                      </button>
                      <div><h3 className="font-semibold">{day.label}</h3><p className="text-xs text-muted-foreground">{active ? `${periods.length} turno(s) configurado(s)` : "Folga · não recebe agendamentos"}</p></div>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${active ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"}`}>{active ? "Ativo" : "Folga"}</span>
                  </div>
                  {active && <div className="mt-4 space-y-3">
                    {periods.map((period, index) => <div key={index} className="space-y-2">
                      {index > 0 && periods[index - 1]!.end_time < period.start_time && <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"><span className="h-px flex-1 bg-current/20"/><span className="inline-flex items-center gap-1.5"><Ban className="h-3.5 w-3.5"/>Pausa · {periods[index - 1]!.end_time} às {period.start_time}</span><span className="h-px flex-1 bg-current/20"/></div>}
                      <div className="rounded-xl bg-muted/40 p-3">
                        <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-muted-foreground">TURNO {index + 1}</span><button type="button" onClick={() => updateDay(day.value, periods.filter((_, i) => i !== index))} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4"/>Remover</button></div>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="space-y-1 text-xs text-muted-foreground">Início<input aria-label={`Início turno ${index + 1} ${day.label}`} className={field} type="time" step="60" value={period.start_time} onChange={(event) => updateDay(day.value, periods.map((item, i) => i === index ? { ...item, start_time: event.target.value } : item))}/></label>
                          <label className="space-y-1 text-xs text-muted-foreground">Encerramento<input aria-label={`Encerramento turno ${index + 1} ${day.label}`} className={field} type="time" step="60" value={period.end_time} onChange={(event) => updateDay(day.value, periods.map((item, i) => i === index ? { ...item, end_time: event.target.value } : item))}/></label>
                        </div>
                      </div>
                    </div>)}
                    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
                    <Button type="button" variant="outline" className="w-full" onClick={() => addShift(day.value)} disabled={periods.length >= 12}><Plus className="mr-2 h-4 w-4"/>Adicionar turno</Button>
                  </div>}
                </article>;
              })}
            </div>
            <div className="rounded-xl border border-dashed p-3 text-xs text-muted-foreground">Os horários de início e encerramento podem ser definidos minuto a minuto. O motor oferece agendamentos em passos de 5 minutos, conforme a duração do serviço e a pausa obrigatória entre clientes.</div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button onClick={() => save.mutate()} disabled={save.isPending || hasErrors || !selectedBarber} className="min-h-11"><Save className="mr-2 h-4 w-4"/>{save.isPending ? "Salvando escala..." : "Salvar escala semanal"}</Button>
            </div>
          </section>

          <section className="panel space-y-4 p-4 sm:p-5">
            <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-2 text-primary"><Copy className="h-5 w-5"/></div><div><h2 className="font-display text-xl">Copiar horários</h2><p className="mt-1 text-sm text-muted-foreground">Replique os turnos de um dia para outros dias da semana.</p></div></div>
            <label className="block space-y-1.5 text-sm font-medium">Copiar configuração de
              <select className={field} value={copySource} onChange={(event) => setCopySource(event.target.value)}>{days.map((day) => <option key={day.value} value={day.value}>{day.label}</option>)}</select>
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {days.filter((day) => String(day.value) !== copySource).map((day) => <label key={day.value} className="flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm"><input type="checkbox" checked={copyTargets.includes(day.value)} onChange={(event) => setCopyTargets((current) => event.target.checked ? [...current, day.value] : current.filter((value) => value !== day.value))} className="h-4 w-4 accent-[var(--primary)]"/>{day.short}</label>)}
            </div>
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={copySchedule}><Copy className="mr-2 h-4 w-4"/>Copiar para dias selecionados</Button>
          </section>

          <section className="panel space-y-4 p-4 sm:p-5">
            <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-2 text-primary"><Ban className="h-5 w-5"/></div><div><h2 className="font-display text-xl">Pausas e bloqueios pontuais</h2><p className="mt-1 text-sm text-muted-foreground">Cadastre almoço excepcional, reunião, compromisso, folga ou férias em datas específicas.</p></div></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 text-xs text-muted-foreground">Data inicial<input className={field} type="date" value={block.date} onChange={(event) => setBlock((current) => ({ ...current, date: event.target.value, end_date: event.target.value }))}/></label>
              {block.all_day ? <label className="space-y-1.5 text-xs text-muted-foreground">Data final<input className={field} type="date" min={block.date} value={block.end_date} onChange={(event) => setBlock((current) => ({ ...current, end_date: event.target.value }))}/></label> : <div className="grid grid-cols-2 gap-2"><label className="space-y-1.5 text-xs text-muted-foreground">Início<input className={field} type="time" step="60" value={block.start_time} onChange={(event) => setBlock((current) => ({ ...current, start_time: event.target.value }))}/></label><label className="space-y-1.5 text-xs text-muted-foreground">Fim<input className={field} type="time" step="60" value={block.end_time} onChange={(event) => setBlock((current) => ({ ...current, end_time: event.target.value }))}/></label></div>}
            </div>
            <label className="flex min-h-11 items-center gap-3 rounded-xl border px-3 text-sm"><input type="checkbox" checked={block.all_day} onChange={(event) => setBlock((current) => ({ ...current, all_day: event.target.checked, end_date: current.date }))} className="h-4 w-4 accent-[var(--primary)]"/>Dia inteiro / ausência de vários dias</label>
            <label className="block space-y-1.5 text-xs text-muted-foreground">Motivo (opcional)<input className={field} maxLength={160} placeholder="Ex.: almoço, reunião, férias..." value={block.reason} onChange={(event) => setBlock((current) => ({ ...current, reason: event.target.value }))}/></label>
            <Button className="w-full sm:w-auto" onClick={() => addBlock.mutate()} disabled={addBlock.isPending || !block.date || (block.all_day ? block.end_date < block.date : block.start_time >= block.end_time)}><Plus className="mr-2 h-4 w-4"/>Adicionar bloqueio</Button>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Bloqueios cadastrados</h3>
              {blocks.length === 0 ? <p className="rounded-xl bg-muted/40 p-3 text-sm text-muted-foreground">Nenhum bloqueio futuro cadastrado para este profissional.</p> : blocks.map((item: any) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border p-3"><div className="min-w-0"><p className="text-sm font-medium">{new Date(item.starts_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} – {new Date(item.ends_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p><p className="text-xs text-muted-foreground">{item.reason || "Bloqueio sem descrição"}</p></div><Button type="button" size="icon" variant="ghost" aria-label="Remover bloqueio" disabled={removeBlock.isPending} onClick={() => removeBlock.mutate(item.id)}><Trash2 className="h-4 w-4 text-destructive"/></Button></div>)}
            </div>
            <p className="text-xs text-muted-foreground">Os bloqueios não apagam agendamentos. Se já existir um atendimento no período, o sistema impedirá o cadastro do bloqueio.</p>
          </section>

          {notice && <p role="status" className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">{notice}</p>}
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><Check className="h-4 w-4 text-emerald-500"/>As exceções específicas já cadastradas continuam preservadas e têm prioridade sobre a escala semanal.</p>
        </>)}
    </div>
  );
}
