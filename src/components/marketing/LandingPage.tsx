import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight, BellRing, CalendarCheck2, CalendarDays, ChartNoAxesCombined,
  Check, ChevronRight, Clock3, Link2, Menu, Scissors, ShieldCheck,
  Sparkles, UserRound, UsersRound, X,
} from "lucide-react";

import { Logo } from "@/components/barber/ui";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ownerSignupSearch = { mode: "cadastrar", redirect: "/painel" } as const;
const navigation = [
  { label: "Recursos", href: "#recursos" },
  { label: "Como funciona", href: "#como-funciona" },
  { label: "Planos", href: "#planos" },
  { label: "Dúvidas", href: "#faq" },
];

const features = [
  { icon: CalendarDays, title: "Agenda inteligente", description: "Organize horários de acordo com a disponibilidade de cada barbeiro e a duração de cada serviço." },
  { icon: Link2, title: "Agendamento online", description: "Compartilhe seu link. O cliente escolhe serviço, profissional e horário disponível." },
  { icon: UsersRound, title: "Equipe e serviços", description: "Gerencie profissionais, serviços, preços e disponibilidades em um só lugar." },
  { icon: UserRound, title: "Histórico de clientes", description: "Consulte cadastros e atendimentos anteriores para ter as informações sempre à mão." },
  { icon: BellRing, title: "Avisos da agenda", description: "Acompanhe novos agendamentos e alterações sem precisar atualizar a página." },
  { icon: ChartNoAxesCombined, title: "Visão financeira", description: "Acompanhe faturamento por período e profissional para entender os resultados." },
];

const steps = [
  { number: "01", title: "Cadastre sua barbearia", description: "Crie sua conta e informe os dados básicos do seu negócio." },
  { number: "02", title: "Configure sua operação", description: "Adicione barbeiros, serviços, preços e horários de atendimento." },
  { number: "03", title: "Compartilhe seu link", description: "Deixe seus clientes escolherem um horário e acompanhe tudo pelo painel." },
];

const faqs = [
  { question: "O BarberCircuit funciona no celular?", answer: "Sim. O painel e a página pública de agendamento podem ser acessados pelo celular, tablet ou computador." },
  { question: "Posso cadastrar vários barbeiros e serviços?", answer: "Sim. Você pode cadastrar sua equipe, serviços, preços, duração e disponibilidade de cada profissional." },
  { question: "O cliente precisa criar uma conta para consultar horários?", answer: "Não. O cliente pode consultar os horários disponíveis e confirma o agendamento com Google ou e-mail." },
  { question: "Como funciona o teste grátis?", answer: "Você tem 14 dias de acesso completo, sem precisar cadastrar cartão de crédito." },
];

function SignupButton({ className, children = "Começar grátis" }: { className?: string; children?: ReactNode }) {
  return (
    <Button asChild variant="gold" className={cn("h-12 rounded-full px-6 font-semibold", className)}>
      <Link to="/auth" search={ownerSignupSearch}>{children}<ArrowRight aria-hidden="true" /></Link>
    </Button>
  );
}

function SectionHeading({ eyebrow, title, description, centered = false }: { eyebrow: string; title: string; description: string; centered?: boolean }) {
  return (
    <div className={cn("max-w-2xl", centered && "mx-auto text-center")}>
      <p className={cn("mb-4 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-primary", centered && "justify-center")}>
        <span className="h-px w-7 bg-primary" aria-hidden="true" />{eyebrow}
      </p>
      <h2 className="text-balance text-3xl font-semibold leading-tight sm:text-5xl">{title}</h2>
      <p className="mt-4 text-base leading-7 text-muted-foreground">{description}</p>
    </div>
  );
}

function DashboardPreview() {
  const appointments = [
    { time: "09:00", name: "Lucas Ferreira", service: "Corte tradicional", status: "Confirmado" },
    { time: "10:30", name: "Rafael Costa", service: "Barba", status: "Confirmado" },
    { time: "14:00", name: "Pedro Almeida", service: "Corte + barba", status: "Pendente" },
  ];
  return (
    <div className="landing-preview relative mx-auto w-full max-w-[590px] lg:ml-auto">
      <div className="absolute -inset-8 -z-10 rounded-full bg-primary/15 blur-3xl" aria-hidden="true" />
      <div className="overflow-hidden rounded-2xl border border-primary/25 bg-card shadow-2xl shadow-black/30">
        <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
          <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-primary" /><span className="size-2 rounded-full bg-primary/50" /><span className="size-2 rounded-full bg-primary/25" /></div>
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Prévia ilustrativa do painel</span>
        </div>
        <div className="grid grid-cols-[54px_minmax(0,1fr)] sm:grid-cols-[145px_minmax(0,1fr)]">
          <aside className="border-r border-border/70 bg-sidebar p-3 sm:p-4">
            <div className="mb-7 flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg bg-gold font-display font-bold text-primary-foreground">B</span><span className="hidden text-xs font-semibold sm:inline">BarberCircuit</span></div>
            <div className="space-y-2">
              {[["Agenda", CalendarDays], ["Clientes", UserRound], ["Equipe", UsersRound], ["Relatórios", ChartNoAxesCombined]].map(([label, Icon], i) => {
                const ItemIcon = Icon as typeof CalendarDays;
                return <div key={label as string} className={cn("flex items-center gap-2 rounded-lg px-2 py-2 text-muted-foreground", i === 0 && "bg-primary/10 text-primary")}><ItemIcon className="size-4 shrink-0" /><span className="hidden text-[10px] sm:inline">{label as string}</span></div>;
              })}
            </div>
          </aside>
          <div className="min-w-0 p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-widest text-primary">Sua operação</p><h3 className="mt-1 text-lg font-semibold sm:text-xl">Agenda do dia</h3></div><span className="grid size-9 place-items-center rounded-full bg-primary/10 text-primary"><CalendarCheck2 className="size-4" /></span></div>
            <div className="mt-5 space-y-3">
              {appointments.map((item, i) => <div key={item.time} className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[48px_minmax(0,1fr)]"><span className="text-xs font-semibold text-muted-foreground">{item.time}</span><div className={cn("rounded-xl border border-border/70 bg-secondary/50 p-3", i === 0 && "border-primary/30 bg-primary/5")}><div className="flex flex-wrap items-center justify-between gap-1"><span className="text-xs font-semibold">{item.name}</span><span className="text-[9px] text-primary">{item.status}</span></div><p className="mt-1 text-[10px] text-muted-foreground">{item.service}</p></div></div>)}
            </div>
            <div className="mt-5 flex items-center gap-2 rounded-lg border border-border/70 bg-background/60 px-3 py-3 text-[10px] text-muted-foreground"><ShieldCheck className="size-4 text-primary" />Horários conforme a disponibilidade cadastrada</div>
          </div>
        </div>
      </div>
      <div className="landing-float absolute -bottom-5 -left-3 flex items-center gap-3 rounded-xl border border-primary/25 bg-popover px-4 py-3 shadow-xl sm:-left-7"><span className="grid size-9 place-items-center rounded-full bg-primary/15 text-primary"><Clock3 className="size-4" /></span><div><p className="text-xs font-semibold">Tudo em um só lugar</p><p className="text-[10px] text-muted-foreground">Agenda, equipe e clientes</p></div></div>
    </div>
  );
}

function MarketingHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/90 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8">
        <a href="#inicio" aria-label="BarberCircuit — início" onClick={() => setOpen(false)}><Logo /></a>
        <nav className="hidden items-center gap-8 lg:flex" aria-label="Navegação principal">{navigation.map(item => <a key={item.href} href={item.href} className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">{item.label}</a>)}</nav>
        <div className="hidden items-center gap-3 sm:flex"><Button asChild variant="ghost" className="rounded-full px-5"><Link to="/auth" search={{ redirect: "/painel" }}>Entrar</Link></Button><SignupButton className="h-10 px-5" /></div>
        <button type="button" className="grid size-10 place-items-center rounded-full border border-border sm:hidden" aria-label={open ? "Fechar menu" : "Abrir menu"} aria-expanded={open} aria-controls="menu-mobile" onClick={() => setOpen(v => !v)}>{open ? <X className="size-5" /> : <Menu className="size-5" />}</button>
      </div>
      {open && <div id="menu-mobile" className="border-t border-border/60 bg-background px-5 pb-5 sm:hidden"><nav className="flex flex-col" aria-label="Navegação para celular">{navigation.map(item => <a key={item.href} href={item.href} onClick={() => setOpen(false)} className="flex min-h-12 items-center justify-between border-b border-border/50 text-sm">{item.label}<ChevronRight className="size-4 text-primary" /></a>)}</nav><div className="mt-4 grid grid-cols-2 gap-3"><Button asChild variant="outline" className="h-11 rounded-full"><Link to="/auth" search={{ redirect: "/painel" }}>Entrar</Link></Button><SignupButton className="h-11 px-3" /></div></div>}
    </header>
  );
}

export function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground">
      <a href="#conteudo" className="fixed left-4 top-3 z-[60] -translate-y-20 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus:translate-y-0">Ir para o conteúdo</a>
      <MarketingHeader />
      <main id="conteudo">
        <section id="inicio" className="landing-hero relative scroll-mt-24">
          <div className="landing-grid absolute inset-0 -z-10" aria-hidden="true" />
          <div className="mx-auto grid max-w-[1200px] items-center gap-14 px-5 pb-20 pt-16 sm:px-8 sm:pb-28 sm:pt-24 lg:grid-cols-2 lg:gap-12">
            <div className="landing-reveal">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/5 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-primary"><Sparkles className="size-3.5" />Sistema de gestão para barbearias</div>
              <h1 className="max-w-[650px] text-balance text-[3.1rem] font-semibold leading-[0.98] sm:text-7xl lg:text-[5rem]">Sua barbearia merece uma gestão <span className="text-gold">à altura.</span></h1>
              <p className="mt-6 max-w-xl text-lg leading-8 text-muted-foreground">Agenda, equipe, clientes e financeiro organizados em um só lugar. Menos improviso na rotina. Mais controle para cuidar do seu negócio.</p>
              <div className="mt-8 flex flex-col gap-3 min-[420px]:flex-row"><SignupButton className="w-full min-[420px]:w-auto" /><Button asChild variant="outline" className="h-12 rounded-full border-border/80 bg-transparent px-6"><a href="#recursos">Conhecer o sistema<ChevronRight /></a></Button></div>
              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground"><span className="inline-flex items-center gap-2"><Check className="size-4 text-primary" />14 dias grátis</span><span className="inline-flex items-center gap-2"><Check className="size-4 text-primary" />Sem cartão de crédito</span><span className="inline-flex items-center gap-2"><Check className="size-4 text-primary" />Acesso pelo celular ou computador</span></div>
            </div>
            <div className="landing-reveal landing-delay-2 pb-5 lg:pb-0"><DashboardPreview /></div>
          </div>
        </section>

        <section className="border-y border-border/70 bg-card/35 px-5 py-8 sm:px-8">
          <div className="mx-auto grid max-w-[1100px] gap-6 sm:grid-cols-3 sm:gap-4">
            {[{ icon: CalendarCheck2, title: "Agenda organizada", text: "Disponibilidade e duração dos serviços" }, { icon: Link2, title: "Agendamento online", text: "Um link para compartilhar com seus clientes" }, { icon: ChartNoAxesCombined, title: "Gestão centralizada", text: "Informações importantes em um só painel" }].map(item => <div key={item.title} className="flex items-center gap-4 sm:justify-center"><span className="grid size-11 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary"><item.icon className="size-5" /></span><div><p className="text-sm font-semibold">{item.title}</p><p className="mt-1 text-xs text-muted-foreground">{item.text}</p></div></div>)}
          </div>
        </section>

        <section id="recursos" className="scroll-mt-24 px-5 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-[1200px]">
            <SectionHeading eyebrow="Sua operação, sob controle" title="Tudo o que sua barbearia precisa para funcionar melhor." description="Ferramentas práticas para organizar o atendimento e acompanhar o negócio sem espalhar informações em vários lugares." centered />
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{features.map(({ icon: Icon, title, description }, i) => <article key={title} className="landing-card group rounded-2xl border border-border/80 bg-card/60 p-6 transition-colors hover:border-primary/40 sm:p-7"><div className="flex items-center justify-between"><span className="grid size-11 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary"><Icon className="size-5" /></span><span className="font-display text-xl text-muted-foreground/40">0{i + 1}</span></div><h3 className="mt-6 text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p></article>)}</div>
          </div>
        </section>

        <section id="como-funciona" className="scroll-mt-24 border-y border-border/70 bg-card/30 px-5 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-[1200px]">
            <SectionHeading eyebrow="Comece sem complicação" title="Da configuração aos primeiros agendamentos." description="Você prepara a barbearia uma vez e compartilha o acesso para seus clientes agendarem." />
            <ol className="mt-12 grid gap-4 lg:grid-cols-3">{steps.map((step, i) => <li key={step.number} className="rounded-2xl border border-border/70 bg-background/60 p-7"><div className="flex items-center justify-between"><span className="font-display text-5xl font-semibold text-gold">{step.number}</span>{i < 2 && <ArrowRight className="hidden size-5 text-primary/50 lg:block" />}</div><h3 className="mt-7 text-lg font-semibold">{step.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{step.description}</p></li>)}</ol>
          </div>
        </section>

        <section className="px-5 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto grid max-w-[1100px] items-center gap-12 lg:grid-cols-2 lg:gap-20">
            <div><SectionHeading eyebrow="Para seus clientes" title="Agendar um horário fica simples." description="Sua barbearia tem uma página pública para apresentar os serviços e permitir que o cliente escolha como e quando quer ser atendido." /><ul className="mt-7 space-y-4">{["Link exclusivo para compartilhar", "Escolha de serviço e profissional", "Consulta dos horários disponíveis", "Confirmação com Google ou e-mail"].map(item => <li key={item} className="flex items-start gap-3 text-sm text-secondary-foreground"><span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary/15 text-primary"><Check className="size-3" /></span>{item}</li>)}</ul><div className="mt-7 rounded-xl border border-primary/20 bg-primary/5 p-4 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mr-2 inline size-4 text-primary" />O cliente consulta os horários disponíveis sem precisar criar uma conta para navegar.</div></div>
            <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-card"><img src="/images/barbershop.jpg" alt="Interior de uma barbearia" width="1536" height="1024" loading="lazy" className="aspect-[4/3] w-full object-cover" /><div className="absolute inset-x-4 bottom-4 rounded-xl border border-primary/25 bg-popover/95 p-4 shadow-2xl backdrop-blur-md sm:inset-x-7 sm:bottom-7 sm:p-6"><p className="text-[10px] font-bold uppercase tracking-widest text-primary">Agendamento online</p><p className="mt-1 text-base font-semibold">O cliente escolhe. Você acompanha.</p><div className="mt-4 grid grid-cols-3 gap-2">{["Serviço", "Barbeiro", "Horário"].map((label, i) => <div key={label} className="rounded-lg border border-border bg-background/70 p-3 text-center"><span className="mx-auto grid size-6 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">{i + 1}</span><p className="mt-2 text-[10px] text-muted-foreground">{label}</p></div>)}</div></div></div>
          </div>
        </section>

        <section id="planos" className="scroll-mt-24 border-y border-border/70 bg-card/30 px-5 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-[1100px]">
            <SectionHeading eyebrow="Planos e preços" title="Uma gestão completa. Sem complicar o preço." description="Escolha a forma de pagamento que combina com sua barbearia. Os dois planos incluem todos os recursos." centered />
            <div className="mx-auto mt-12 grid max-w-4xl gap-5 lg:grid-cols-2">
              <article className="flex flex-col rounded-2xl border border-border/70 bg-background/70 p-7 sm:p-8"><p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Mensal</p><h3 className="mt-3 text-2xl font-semibold">Flexibilidade para sua rotina.</h3><p className="mt-2 text-sm text-muted-foreground">Ideal para quem prefere pagar mês a mês.</p><div className="mt-7 flex items-baseline gap-2"><span className="text-4xl font-semibold tracking-tight">R$ 59,90</span><span className="text-sm text-muted-foreground">/ mês</span></div><p className="mt-2 text-xs text-muted-foreground">Cobrança mensal via Pix.</p><div className="my-6 h-px bg-border/70" /><p className="text-sm font-semibold">Tudo incluso:</p><ul className="mt-4 flex-1 space-y-3">{["Agendamento online e agenda inteligente", "Gestão de equipe, serviços e clientes", "Financeiro, comissões e relatórios", "Agendamentos ilimitados"].map(x => <li key={x} className="flex gap-3 text-sm text-secondary-foreground"><Check className="size-4 shrink-0 text-primary" />{x}</li>)}</ul><SignupButton className="mt-8 w-full" /></article>
              <article className="relative flex flex-col overflow-hidden rounded-2xl border border-primary/50 bg-card p-7 shadow-xl shadow-primary/5 sm:p-8"><div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/40 via-gold to-primary/40" /><div className="flex items-center justify-between"><p className="text-xs font-bold uppercase tracking-widest text-primary">Anual</p><span className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-[10px] font-bold uppercase text-primary">Mais econômico</span></div><h3 className="mt-3 text-2xl font-semibold">Mais economia o ano todo.</h3><p className="mt-2 text-sm text-muted-foreground">Pague uma vez e mantenha sua operação organizada.</p><div className="mt-5 w-fit rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">2 meses grátis · economize 16%</div><div className="mt-5 flex items-baseline gap-2"><span className="text-4xl font-semibold tracking-tight">R$ 599,00</span><span className="text-sm text-muted-foreground">/ ano</span></div><p className="mt-1 text-sm font-medium text-primary">Equivale a R$ 49,92 por mês.</p><p className="mt-2 text-xs text-muted-foreground">Cobrança anual única via Pix.</p><div className="my-6 h-px bg-border/70" /><p className="text-sm font-semibold">Tudo incluso:</p><ul className="mt-4 flex-1 space-y-3">{["Agendamento online e agenda inteligente", "Gestão de equipe, serviços e clientes", "Financeiro, comissões e relatórios", "Agendamentos ilimitados"].map(x => <li key={x} className="flex gap-3 text-sm text-secondary-foreground"><Check className="size-4 shrink-0 text-primary" />{x}</li>)}</ul><SignupButton className="mt-8 w-full" /></article>
            </div>
            <p className="mt-7 text-center text-xs text-muted-foreground">Experimente por 14 dias com acesso completo, sem cartão de crédito.</p>
          </div>
        </section>

        <section id="faq" className="scroll-mt-24 border-t border-border/70 bg-card/30 px-5 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto grid max-w-[1050px] gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20"><SectionHeading eyebrow="Dúvidas frequentes" title="Tudo claro antes de começar." description="Veja as respostas para as perguntas mais comuns sobre o BarberCircuit." /><Accordion type="single" collapsible className="w-full">{faqs.map((faq, i) => <AccordionItem key={faq.question} value={`item-${i}`} className="border-border/70"><AccordionTrigger className="min-h-14 py-4 text-left text-sm font-semibold hover:text-primary hover:no-underline">{faq.question}</AccordionTrigger><AccordionContent className="max-w-xl pb-5 text-sm leading-6 text-muted-foreground">{faq.answer}</AccordionContent></AccordionItem>)}</Accordion></div>
        </section>

        <section className="px-5 py-20 sm:px-8 sm:py-28"><div className="landing-cta relative mx-auto max-w-[1200px] overflow-hidden rounded-3xl border border-primary/25 bg-card px-6 py-14 text-center sm:px-12 sm:py-20"><div className="landing-grid absolute inset-0 opacity-60" aria-hidden="true" /><div className="relative"><span className="mx-auto grid size-14 place-items-center rounded-2xl border border-primary/25 bg-primary/10 text-primary"><Scissors className="size-6" /></span><h2 className="mx-auto mt-7 max-w-3xl text-balance text-3xl font-semibold leading-tight sm:text-5xl">Chegou a hora de profissionalizar a gestão da sua <span className="text-gold">barbearia.</span></h2><p className="mx-auto mt-5 max-w-xl text-base leading-7 text-muted-foreground">Comece hoje com 14 dias de acesso completo. Sem cartão de crédito.</p><div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row"><SignupButton className="w-full sm:w-auto" /><Button asChild variant="link" className="h-12 text-secondary-foreground"><Link to="/auth" search={{ redirect: "/painel" }}>Já tenho uma conta</Link></Button></div></div></div></section>
      </main>
      <footer className="border-t border-border/70 px-5 py-8 sm:px-8"><div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-5 sm:flex-row"><a href="#inicio" aria-label="Voltar ao início"><Logo /></a><p className="text-center text-xs text-muted-foreground">Gestão profissional para a sua barbearia.</p><nav className="flex flex-wrap items-center justify-center gap-5 text-sm" aria-label="Links do rodapé"><Link to="/privacidade" className="text-muted-foreground hover:text-foreground">Política de Privacidade</Link><Link to="/auth" search={{ redirect: "/painel" }} className="text-muted-foreground hover:text-foreground">Entrar</Link><Link to="/auth" search={ownerSignupSearch} className="font-semibold text-primary">Começar agora</Link></nav></div></footer>
    </div>
  );
}
