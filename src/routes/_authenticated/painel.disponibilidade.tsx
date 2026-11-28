import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/barber/ui";
import { getBarberAvailability, createBarberTimeBlock, deleteBarberTimeBlock } from "@/lib/availability.functions";

export const Route = createFileRoute("/_authenticated/painel/disponibilidade")({
  head: () => ({ meta: [{ title: "Disponibilidade — BarberCircuit" }, { name: "description", content: "Gerencie a agenda livre e bloqueie os períodos em que cada profissional não atende." }] }),
  component: Availability,
});
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const field = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

function Availability() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["barber-availability"], queryFn: () => getBarberAvailability() });
  const [barberId, setBarberId] = useState("");
  const [blockDate, setBlockDate] = useState(today());
  const [blockEndDate, setBlockEndDate] = useState(today());
  const [allDay, setAllDay] = useState(false);
  const [blockStart, setBlockStart] = useState("12:00");
  const [blockEnd, setBlockEnd] = useState("13:00");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["barber-availability"] });
  const selected = barberId || data?.barbers[0]?.id || "";
  const block = useMutation({
    mutationFn: () => createBarberTimeBlock({ data: {
      barber_id: selected, date: blockDate, end_date: allDay ? blockEndDate : blockDate,
      all_day: allDay, start_time: blockStart, end_time: blockEnd, reason,
    } }),
    onSuccess: () => { setMessage("Bloqueio salvo com sucesso."); refresh(); },
    onError: (e) => setMessage(e.message),
  });
  const removeBlock = useMutation({ mutationFn: (id: string) => deleteBarberTimeBlock({ data: { id } }), onSuccess: () => { setMessage("Bloqueio removido."); refresh(); }, onError: (e) => setMessage(e.message) });
  const blocks = (data?.blocks ?? []).filter((x: any) => x.barber_id === selected);
  const name = (id: string) => data?.barbers.find((b: any) => b.id === id)?.name ?? "Barbeiro";
  return <>
    <PageHeader demo={false} title="Disponibilidade" subtitle="A agenda fica livre 24 horas por dia. Bloqueie somente os períodos em que o profissional não poderá atender." />
    {isLoading && <div className="panel p-6 text-muted-foreground">Carregando disponibilidade...</div>}
    {error && <div role="alert" className="panel p-5 text-destructive">{error.message}</div>}
    {!isLoading && data && <>
      {data.barbers.length === 0 ? <div className="panel p-8 text-center text-muted-foreground">Cadastre um barbeiro antes de configurar os bloqueios.</div> : <>
        <div className="panel mb-5 space-y-3 p-4">
          <label className="block text-sm font-medium">Profissional</label>
          <select className={field} value={selected} onChange={(e) => setBarberId(e.target.value)}>{data.barbers.map((b: any) => <option key={b.id} value={b.id}>{b.name}{b.active ? "" : " (inativo)"}</option>)}</select>
          <div className="rounded-md bg-secondary p-3 text-sm text-muted-foreground"><strong className="text-foreground">Agenda livre 24h.</strong> Não é necessário cadastrar expediente semanal. Os horários ocupados por agendamentos ou bloqueios não aparecem para os clientes.</div>
        </div>
        <div className="grid gap-5 xl:grid-cols-2">
          <section className="panel space-y-4 p-5">
            <div className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-primary"/><h2 className="font-display text-xl">Bloquear horários</h2></div>
            <p className="text-sm text-muted-foreground">Bloqueie um intervalo, um dia inteiro ou vários dias, como férias e folgas. O bloqueio não cancela agendamentos existentes.</p>
            <label className="block text-sm">Data inicial<input className={field+" mt-1"} type="date" min={today()} value={blockDate} onChange={(e)=>{setBlockDate(e.target.value);if(e.target.value>blockEndDate)setBlockEndDate(e.target.value);}}/></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allDay} onChange={(e)=>setAllDay(e.target.checked)}/> Bloquear o dia inteiro</label>
            {allDay ? <label className="block text-sm">Último dia do bloqueio<input className={field+" mt-1"} type="date" min={blockDate} value={blockEndDate} onChange={(e)=>setBlockEndDate(e.target.value)}/></label> :
              <div className="grid grid-cols-2 gap-3"><label className="text-sm">Início<input className={field+" mt-1"} type="time" value={blockStart} onChange={(e)=>setBlockStart(e.target.value)}/></label><label className="text-sm">Fim<input className={field+" mt-1"} type="time" value={blockEnd} onChange={(e)=>setBlockEnd(e.target.value)}/></label></div>}
            <label className="block text-sm">Motivo (opcional)<input className={field+" mt-1"} maxLength={160} value={reason} onChange={(e)=>setReason(e.target.value)} placeholder="Ex.: Almoço, compromisso, férias"/></label>
            <Button onClick={()=>block.mutate()} disabled={!selected||block.isPending||!blockDate||(allDay&&blockEndDate<blockDate)}><Plus/> {block.isPending ? "Salvando..." : "Adicionar bloqueio"}</Button>
          </section>
          <section className="panel space-y-4 p-5">
            <div className="flex items-center justify-between gap-2"><h2 className="font-display text-xl">Bloqueios de {name(selected)}</h2><span className="rounded-full bg-secondary px-2 py-1 text-xs">{blocks.length}</span></div>
            <div className="space-y-2">
              {blocks.length===0 && <p className="text-sm text-muted-foreground">Nenhum bloqueio futuro cadastrado.</p>}
              {blocks.map((b:any)=><div key={b.id} className="flex items-center justify-between gap-3 rounded-md bg-secondary p-3 text-sm"><span className="min-w-0"><strong>{new Date(b.starts_at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})}</strong> · {new Date(b.starts_at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"})}–{new Date(b.ends_at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})!==new Date(b.starts_at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}) ? new Date(b.ends_at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})+" · " : ""}{new Date(b.ends_at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"})}<span className="block truncate text-muted-foreground">{b.reason||"Indisponível"}</span></span><Button size="icon" variant="ghost" aria-label="Remover bloqueio" onClick={()=>removeBlock.mutate(b.id)} disabled={removeBlock.isPending}><Trash2 className="h-4 w-4"/></Button></div>)}
            </div>
          </section>
        </div>
        {message && <p role="status" className="mt-4 text-sm text-muted-foreground">{message}</p>}
      </>}
    </>}
  </>;
}
