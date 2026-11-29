import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getPublicBarberAgenda } from "@/lib/catalog.functions";
import { brl } from "@/lib/format";

export const Route=createFileRoute("/agenda/$token")({
  head:()=>({meta:[{title:"Agenda do profissional — BarberCircuit"},{name:"robots",content:"noindex,nofollow"}]}),
  component:Agenda,
});

function fmt(v:string,style:Intl.DateTimeFormatOptions,timezone:string){
  return new Intl.DateTimeFormat("pt-BR",{...style,timeZone:timezone}).format(new Date(v));
}

function Agenda(){
  const {token}=Route.useParams();
  const qc=useQueryClient();
  const queryKey=["public-barber-agenda",token];
  const q=useQuery({queryKey,queryFn:()=>getPublicBarberAgenda({data:{token}}),refetchOnWindowFocus:true});
  useEffect(()=>{
    const ch=supabase.channel(`barber-agenda:${token}`,{config:{private:false}})
      .on("broadcast",{event:"agenda_changed"},()=>void qc.invalidateQueries({queryKey}))
      .subscribe();
    return()=>{void supabase.removeChannel(ch)};
  },[token,qc]);
  if(q.isPending)return <main className="grid min-h-screen place-items-center">Carregando agenda...</main>;
  if(q.isError)return <main className="grid min-h-screen place-items-center p-6"><section className="panel p-8 text-center"><h1 className="text-xl font-semibold">Link indisponível</h1><p className="mt-2 text-sm text-muted-foreground">{q.error.message}</p></section></main>;
  const timezone=q.data.timezone || "America/Sao_Paulo";
  return <main className="min-h-screen px-4 py-7"><div className="mx-auto max-w-3xl space-y-5">
    <header className="panel p-6"><p className="text-xs uppercase tracking-widest text-primary">BarberCircuit · Agenda exclusiva</p><h1 className="mt-2 text-3xl font-semibold">{q.data.barberName}</h1><p className="mt-2 text-sm text-muted-foreground">Somente visualização · Atualização em tempo real</p></header>
    <h2 className="text-xl font-semibold">Próximos atendimentos</h2>
    {q.data.appointments.length===0?<div className="panel p-8 text-center text-sm text-muted-foreground">Nenhum atendimento nos próximos 30 dias.</div>:q.data.appointments.map((a:any)=><article key={a.id} className="panel space-y-3 p-5">
      <div className="flex flex-wrap justify-between gap-2"><div><p className="text-xs text-muted-foreground">{fmt(a.starts_at,{dateStyle:"full"},timezone)}</p><p className="text-2xl font-semibold">{fmt(a.starts_at,{hour:"2-digit",minute:"2-digit"},timezone)} – {fmt(a.ends_at,{hour:"2-digit",minute:"2-digit"},timezone)}</p></div><span className="rounded-full bg-primary/10 px-3 py-1 text-xs text-primary">{a.status}</span></div>
      <p className="text-sm">{a.customers?.name??"Cliente"} · {a.services?.name??"Serviço"}</p>
      <div className="flex justify-end text-sm text-muted-foreground"><span>{brl(Number(a.price))}</span></div>
    </article>)}
  </div></main>;
}
