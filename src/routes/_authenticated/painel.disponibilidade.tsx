import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Copy, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/barber/ui";
import { getBarberAvailability, saveBarberWeeklyHours, createBarberTimeBlock, deleteBarberTimeBlock } from "@/lib/availability.functions";

export const Route = createFileRoute("/_authenticated/painel/disponibilidade")({
  head: () => ({ meta: [{ title: "Disponibilidade — BarberCircuit" }, { name: "description", content: "Configure os dias e horários de atendimento de cada profissional." }] }),
  component: Availability,
});

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const field = "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";
const days = [
  { value: 1, label: "Segunda-feira", short: "Seg" }, { value: 2, label: "Terça-feira", short: "Ter" },
  { value: 3, label: "Quarta-feira", short: "Qua" }, { value: 4, label: "Quinta-feira", short: "Qui" },
  { value: 5, label: "Sexta-feira", short: "Sex" }, { value: 6, label: "Sábado", short: "Sáb" },
  { value: 0, label: "Domingo", short: "Dom" },
];
type Interval = { id?: string; start_time: string; end_time: string };
type Schedule = Record<number, Interval[]>;
const emptySchedule = (): Schedule => ({0:[],1:[],2:[],3:[],4:[],5:[],6:[]});

function Availability() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["barber-availability"], queryFn: () => getBarberAvailability() });
  const [barberId, setBarberId] = useState("");
  const [schedule, setSchedule] = useState<Schedule>(emptySchedule);
  const [copySource, setCopySource] = useState("1");
  const [copyTargets, setCopyTargets] = useState<number[]>([]);
  const [blockDate, setBlockDate] = useState(today());
  const [blockEndDate, setBlockEndDate] = useState(today());
  const [allDay, setAllDay] = useState(false);
  const [blockStart, setBlockStart] = useState("12:00");
  const [blockEnd, setBlockEnd] = useState("13:00");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const selected = barberId || data?.barbers[0]?.id || "";

  useEffect(() => {
    if (!data || !selected) return;
    const next = emptySchedule();
    for (const row of data.hours ?? []) if (row.barber_id === selected) {
      next[row.day_of_week] = [...(next[row.day_of_week] ?? []), { id: row.id, start_time: row.start_time.slice(0,5), end_time: row.end_time.slice(0,5) }];
    }
    setSchedule(next);
  }, [data, selected]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["barber-availability"] });
  const save = useMutation({
    mutationFn: () => saveBarberWeeklyHours({ data: { barber_id: selected, days: days.map(day => ({ day_of_week: day.value, intervals: schedule[day.value] ?? [] })) } }),
    onSuccess: () => { setMessage("Disponibilidade salva com sucesso."); refresh(); },
    onError: (e) => { setMessage(e.message || "Não foi possível salvar a disponibilidade."); refresh(); },
  });
  const block = useMutation({
    mutationFn: () => createBarberTimeBlock({ data: { barber_id: selected, date: blockDate, end_date: allDay ? blockEndDate : blockDate, all_day: allDay, start_time: blockStart, end_time: blockEnd, reason } }),
    onSuccess: () => { setMessage("Bloqueio salvo com sucesso."); refresh(); },
    onError: (e) => setMessage(e.message),
  });
  const removeBlock = useMutation({ mutationFn: (id: string) => deleteBarberTimeBlock({ data: { id } }), onSuccess: () => { setMessage("Bloqueio removido."); refresh(); }, onError: (e) => setMessage(e.message) });
  const blocks = (data?.blocks ?? []).filter((x: any) => x.barber_id === selected);
  const name = (id: string) => data?.barbers.find((b: any) => b.id === id)?.name ?? "Barbeiro";
  const totalShifts = useMemo(() => Object.values(schedule).reduce((sum, value) => sum + value.length, 0), [schedule]);

  function updateDay(day: number, intervals: Interval[]) { setSchedule(current => ({ ...current, [day]: intervals })); setMessage(""); }
  function toggleDay(day: number, enabled: boolean) { updateDay(day, enabled ? [{ start_time: "09:00", end_time: "18:00" }] : []); }
  function updateInterval(day: number, index: number, key: "start_time" | "end_time", value: string) {
    updateDay(day, (schedule[day] ?? []).map((item, i) => i === index ? { ...item, [key]: value } : item));
  }
  function addInterval(day: number) {
    const current = schedule[day] ?? [];
    if (current.length >= 6) { setMessage("Você pode cadastrar até 6 períodos por dia."); return; }
    const lastEnd = current[current.length - 1]?.end_time ?? "09:00";
    const [hour, minute] = lastEnd.split(":").map(Number);
    const start = lastEnd < "23:00" ? lastEnd : "09:00";
    const end = `${String(Math.min(23, hour! + 1)).padStart(2,"0")}:${String(minute).padStart(2,"0")}`;
    updateDay(day, [...current, { start_time: start, end_time: end }]);
  }
  function copySchedule() {
    if (!copyTargets.length) { setMessage("Selecione pelo menos um dia para receber os horários."); return; }
    const source = schedule[Number(copySource)] ?? [];
    setSchedule(current => {
      const next = { ...current };
      for (const target of copyTargets) next[target] = source.map(({ start_time, end_time }) => ({ start_time, end_time }));
      return next;
    });
    setMessage("Horários copiados. Clique em Salvar disponibilidade para confirmar.");
  }

  return <>
    <PageHeader demo={false} title="Minha disponibilidade" subtitle="Defina quando cada profissional pode receber agendamentos." />
    {isLoading && <div className="panel p-6 text-muted-foreground">Carregando disponibilidade...</div>}
    {error && <div role="alert" className="panel p-5 text-destructive">{error.message}</div>}
    {!isLoading && data && <>
      {!data.barbers.length ? <div className="panel p-8 text-center text-muted-foreground">Cadastre um profissional antes de configurar a disponibilidade.</div> : <>
        <div className="panel mb-5 space-y-3 p-4 sm:p-5">
          <label className="block text-sm font-medium">Profissional</label>
          <select className={field} value={selected} onChange={e => { setBarberId(e.target.value); setMessage(""); }} aria-label="Selecionar profissional">
            {data.barbers.map((b: any) => <option key={b.id} value={b.id}>{b.name}{b.active ? "" : " (inativo)"}</option>)}
          </select>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="rounded-full bg-secondary px-2.5 py-1">Configuração individual</span><span>{totalShifts} períodos configurados na semana</span>
          </div>
        </div>

        <section className="panel mb-5 space-y-4 p-4 sm:p-5">
          <div><h2 className="font-display text-xl">Copiar horários</h2><p className="mt-1 text-sm text-muted-foreground">Aplique a mesma jornada em outros dias da semana.</p></div>
          <div className="grid gap-3 md:grid-cols-[1fr_2fr]">
            <label className="block text-sm font-medium">Copiar de
              <select className={field+" mt-1"} value={copySource} onChange={e=>setCopySource(e.target.value)}>{days.map(day=><option key={day.value} value={day.value}>{day.label}</option>)}</select>
            </label>
            <div className="space-y-2"><span className="block text-sm font-medium">Aplicar em</span><div className="flex flex-wrap gap-2">
              {days.map(day=><label key={day.value} className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input type="checkbox" className="accent-primary" checked={copyTargets.includes(day.value)} onChange={e=>setCopyTargets(current=>e.target.checked?[...current,day.value]:current.filter(v=>v!==day.value))}/>{day.short}
              </label>)}
            </div></div>
          </div>
          <Button type="button" variant="outline" onClick={copySchedule}><Copy className="mr-2 h-4 w-4"/>Copiar horários</Button>
        </section>

        <section className="space-y-3">
          <div><h2 className="font-display text-xl">Horários da semana</h2><p className="text-sm text-muted-foreground">Ative os dias e adicione um ou mais períodos de atendimento.</p></div>
          <div className="grid gap-3 lg:grid-cols-2">
            {days.map(day => {
              const intervals = schedule[day.value] ?? [];
              const enabled = intervals.length > 0;
              return <article key={day.value} className="panel space-y-4 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div><h3 className="font-semibold">{day.label}</h3><p className="text-xs text-muted-foreground">{enabled ? intervals.length+" período(s) de atendimento" : "Dia de folga"}</p></div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-primary" checked={enabled} onChange={e=>toggleDay(day.value,e.target.checked)}/>{enabled?"Ativo":"Folga"}</label>
                </div>
                {enabled ? <div className="space-y-3">
                  {intervals.map((interval,index)=><div key={interval.id ?? day.value+"-"+index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                    <label className="min-w-0 text-xs font-medium text-muted-foreground">Início<input className={field+" mt-1"} type="time" value={interval.start_time} onChange={e=>updateInterval(day.value,index,"start_time",e.target.value)} aria-label={day.label+" início do período "+(index+1)}/></label>
                    <label className="min-w-0 text-xs font-medium text-muted-foreground">Fim<input className={field+" mt-1"} type="time" value={interval.end_time} onChange={e=>updateInterval(day.value,index,"end_time",e.target.value)} aria-label={day.label+" fim do período "+(index+1)}/></label>
                    <Button type="button" size="icon" variant="ghost" aria-label={"Remover período "+(index+1)+" de "+day.label} onClick={()=>updateDay(day.value,intervals.filter((_,i)=>i!==index))}><Trash2 className="h-4 w-4"/></Button>
                  </div>)}
                  <Button type="button" size="sm" variant="outline" onClick={()=>addInterval(day.value)} disabled={intervals.length>=6}><Plus className="mr-1 h-4 w-4"/>Adicionar período</Button>
                </div> : <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Este profissional não atende neste dia.</div>}
              </article>;
            })}
          </div>
        </section>

        <div className="sticky bottom-3 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-background/95 p-3 shadow-lg backdrop-blur">
          <div className="min-w-0 text-sm text-muted-foreground" role="status">{message || "Ajuste os horários e salve suas alterações."}</div>
          <Button onClick={()=>save.mutate()} disabled={save.isPending||!selected}>{save.isPending?"Salvando...":<><Save className="mr-2 h-4 w-4"/>Salvar disponibilidade</>}</Button>
        </div>

        <section className="panel mt-8 space-y-4 p-4 sm:p-5">
          <div className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-primary"/><h2 className="font-display text-xl">Bloqueios da agenda</h2></div>
          <p className="text-sm text-muted-foreground">Os bloqueios continuam funcionando e prevalecem sobre os horários semanais.</p>
          <div className="grid gap-5 xl:grid-cols-2">
            <div className="space-y-3">
              <label className="block text-sm">Data inicial<input className={field+" mt-1"} type="date" min={today()} value={blockDate} onChange={e=>{setBlockDate(e.target.value);if(e.target.value>blockEndDate)setBlockEndDate(e.target.value);}}/></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allDay} onChange={e=>setAllDay(e.target.checked)}/>Bloquear o dia inteiro</label>
              {allDay ? <label className="block text-sm">Último dia do bloqueio<input className={field+" mt-1"} type="date" min={blockDate} value={blockEndDate} onChange={e=>setBlockEndDate(e.target.value)}/></label> :
                <div className="grid grid-cols-2 gap-3"><label className="text-sm">Início<input className={field+" mt-1"} type="time" value={blockStart} onChange={e=>setBlockStart(e.target.value)}/></label><label className="text-sm">Fim<input className={field+" mt-1"} type="time" value={blockEnd} onChange={e=>setBlockEnd(e.target.value)}/></label></div>}
              <label className="block text-sm">Motivo (opcional)<input className={field+" mt-1"} maxLength={160} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Ex.: Compromisso, folga ou férias"/></label>
              <Button onClick={()=>block.mutate()} disabled={!selected||block.isPending||!blockDate||(allDay&&blockEndDate<blockDate)}><Plus className="mr-2 h-4 w-4"/>{block.isPending?"Salvando...":"Adicionar bloqueio"}</Button>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Bloqueios de {name(selected)}</h3><span className="rounded-full bg-secondary px-2 py-1 text-xs">{blocks.length}</span></div>
              {!blocks.length&&<p className="text-sm text-muted-foreground">Nenhum bloqueio futuro cadastrado.</p>}
              {blocks.map((b:any)=><div key={b.id} className="flex items-center justify-between gap-3 rounded-xl bg-secondary p-3 text-sm"><span className="min-w-0"><strong>{new Date(b.starts_at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})}</strong> · {new Date(b.starts_at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"})}–{new Date(b.ends_at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})!==new Date(b.starts_at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})?new Date(b.ends_at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})+" · ":""}{new Date(b.ends_at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"})}<span className="block truncate text-muted-foreground">{b.reason||"Indisponível"}</span></span><Button size="icon" variant="ghost" aria-label="Remover bloqueio" onClick={()=>removeBlock.mutate(b.id)} disabled={removeBlock.isPending}><Trash2 className="h-4 w-4"/></Button></div>)}
            </div>
          </div>
        </section>
      </>}
    </>}
  </>;
}
