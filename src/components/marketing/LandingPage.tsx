import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BellRing,
  CalendarCheck2,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  Link2,
  Menu,
  Scissors,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";

import { Logo } from "@/components/barber/ui";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
const ownerSignupSearch = { mode: "cadastrar", redirect: "/painel" } as const;

const navigation = [
  { label: "Funcionalidades", href: "#funcionalidades" },
  { label: "Como funciona", href: "#como-funciona" },
  { label: "Planos", href: "#planos" },
  { label: "FAQ", href: "#faq" },
];

const benefits = [
  {
    icon: CalendarDays,
    label: "Agenda inteligente",
    description: "Horários organizados conforme a disponibilidade de cada barbeiro.",
  },
  {
    icon: CalendarCheck2,
    label: "Agendamento online",
    description: "Clientes escolhem serviço, profissional e horário antes de entrar; confirmam com Google ou e-mail.",
  },
  {
    icon: UserRound,
    label: "Gestão de clientes",
    description: "Cadastros e histórico de atendimentos.",
  },
  {
    icon: UsersRound,
    label: "Gestão da equipe",
    description: "Barbeiros, serviços, preços e horários.",
  },
  {
    icon: BellRing,
    label: "Notificações em tempo real",
    description: "Acompanhe novos agendamentos.",
  },
  {
    icon: ChartNoAxesCombined,
    label: "Relatórios financeiros",
    description: "Acompanhe o faturamento por período e profissional.",
  },
];

const features = [
  {
    icon: CalendarDays,
    number: "01",
    title: "Agenda inteligente",
    description:
      "Horários calculados pela disponibilidade de cada profissional, pela duração real dos serviços e pelo intervalo de 5 minutos entre atendimentos.",
    detail: "Disponibilidade, duração e intervalo trabalhando juntos.",
  },
  {
    icon: Link2,
    number: "02",
    title: "Agendamento online",
    description:
      "Uma página pública exclusiva para sua barbearia: o cliente escolhe serviço, profissional, data e horário livre sem precisar entrar. A confirmação acontece no final, com Google ou e-mail.",
    detail: "Seu link, seus serviços e sua equipe.",
  },
  {
    icon: UserRound,
    number: "03",
    title: "Gestão de clientes",
    description:
      "Cadastre clientes, encontre contatos rapidamente e consulte o histórico de agendamentos para acompanhar cada relacionamento.",
    detail: "Informações centralizadas e fáceis de consultar.",
  },
  {
    icon: UsersRound,
    number: "04",
    title: "Equipe e serviços",
    description:
      "Organize barbeiros, especialidades, serviços, preços e durações. Configure expedientes e bloqueios individuais de agenda.",
    detail: "A operação configurada do seu jeito.",
  },
  {
    icon: BellRing,
    number: "05",
    title: "Notificações",
    description:
      "Acompanhe novos agendamentos e mudanças na agenda em tempo real, com alerta sonoro no painel depois de ativado.",
    detail: "Novidades da agenda sem precisar atualizar a página.",
  },
  {
    icon: ChartNoAxesCombined,
    number: "06",
    title: "Relatórios",
    description:
      "Consulte faturamento por período e por barbeiro, com receitas calculadas somente a partir dos serviços concluídos.",
    detail: "Uma leitura clara do que foi realizado.",
  },
];

const steps = [
  {
    number: "01",
    title: "Crie sua barbearia",
    description: "Faça seu cadastro e configure as informações do seu negócio.",
  },
  {
    number: "02",
    title: "Organize sua operação",
    description: "Cadastre barbeiros, serviços, preços e disponibilidades.",
  },
  {
    number: "03",
    title: "Comece a receber agendamentos",
    description: "Compartilhe seu link e acompanhe sua barbearia pelo painel.",
  },
];

const differentiators = [
  {
    icon: CalendarCheck2,
    title: "Tudo em um só lugar",
    description: "Agenda, clientes, equipe e faturamento reunidos em uma única plataforma.",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Acesso de qualquer lugar",
    description: "Use o BarberCircuit pelo celular ou computador, direto no navegador.",
  },
  {
    icon: UsersRound,
    title: "Mais organização",
    description: "Cada barbeiro conta com sua própria disponibilidade e horários.",
  },
  {
    icon: ShieldCheck,
    title: "Mais controle",
    description: "Notificações em tempo real e acompanhamento dos resultados da barbearia.",
  },
  {
    icon: UserRound,
    title: "Acesso rápido com Google",
    description: "O cliente escolhe tudo primeiro e confirma o agendamento com sua conta Google ou e-mail.",
  },
];

const faqs = [
  {
    question: "Preciso instalar algum programa?",
    answer:
      "Não. O BarberCircuit funciona pelo navegador, sem instalação de programa no computador ou aplicativo no celular.",
  },
  {
    question: "Funciona no celular?",
    answer:
      "Sim. O painel e a página de agendamento foram desenvolvidos para se adaptar a celulares, tablets e computadores.",
  },
  {
    question: "Posso cadastrar meus barbeiros e serviços?",
    answer:
      "Sim. Você cadastra sua equipe e seus serviços com preço e duração, além de configurar a disponibilidade de cada profissional.",
  },
  {
    question: "Como começo a usar?",
    answer:
      "Clique em “Começar agora”, crie sua conta e confirme o e-mail. Depois, acesse o painel e configure sua barbearia para começar a usar a agenda.",
  },
  {
    question: "O cliente precisa ter conta para ver os horários?",
    answer:
      "Não! O cliente acessa o link da sua barbearia, escolhe o serviço, o profissional, a data e o horário livre sem nenhuma barreira. Apenas na etapa final ele confirma a reserva com 1 clique usando a conta Google ou e-mail.",
  },
  {
    question: "Como funciona o período de teste de 14 dias?",
    answer:
      "Ao se cadastrar, sua barbearia tem 14 dias de acesso irrestrito a todos os recursos (agenda, relatórios, equipe e agendamento online). Não exigimos cartão de crédito para começar.",
  },
];

function SignupButton({
  className,
  children = "Começar agora",
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Button asChild variant="gold" className={cn("h-12 rounded-full px-6", className)}>
      <Link to="/auth" search={ownerSignupSearch}>
        {children}
        <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="max-w-2xl">
      <p className="mb-4 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.22em] text-primary">
        <span className="h-px w-8 bg-primary" aria-hidden="true" />
        {eyebrow}
      </p>
      <h2 className="text-balance text-4xl font-semibold leading-[1.05] sm:text-5xl">{title}</h2>
      <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground">{description}</p>
    </div>
  );
}

function DashboardPreview() {
  return (
    <div className="landing-preview relative mx-auto w-full max-w-[570px] lg:ml-auto">
      <div
        className="absolute -inset-8 -z-10 rounded-full bg-primary/10 blur-3xl"
        aria-hidden="true"
      />
      <div className="overflow-hidden rounded-2xl border border-primary/20 bg-card shadow-2xl shadow-background">
        <div className="flex items-center justify-between border-b border-border/80 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-primary/50" />
            <span className="size-2 rounded-full bg-primary/25" />
            <span className="size-2 rounded-full bg-primary/15" />
          </div>
          <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-muted-foreground sm:text-[10px]">
            Prévia ilustrativa
          </span>
        </div>

        <div className="grid grid-cols-[52px_minmax(0,1fr)] sm:grid-cols-[128px_minmax(0,1fr)]">
          <div className="border-r border-border/70 bg-sidebar p-3 sm:p-4">
            <div className="mb-7 flex items-center gap-2 text-primary">
              <span className="grid size-7 shrink-0 place-items-center rounded-md bg-gold font-display text-sm font-bold text-primary-foreground">
                B
              </span>
              <span className="hidden font-display text-sm font-semibold text-foreground sm:inline">
                BarberCircuit
              </span>
            </div>
            <div className="space-y-2">
              {[CalendarDays, UserRound, Scissors, ChartNoAxesCombined].map((Icon, index) => (
                <div
                  key={index}
                  className={cn(
                    "flex h-9 items-center gap-2 rounded-md px-2 text-muted-foreground",
                    index === 0 && "bg-primary/10 text-primary",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="hidden text-[10px] sm:inline">
                    {["Agenda", "Clientes", "Serviços", "Relatórios"][index]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="min-w-0 p-4 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.18em] text-primary">
                  Visão da agenda
                </p>
                <h3 className="mt-1 truncate font-sans text-lg font-semibold sm:text-xl">
                  Atendimentos do dia
                </h3>
              </div>
              <span className="grid size-9 shrink-0 place-items-center rounded-full border border-primary/25 bg-primary/10 text-primary">
                <BellRing className="size-4" aria-hidden="true" />
              </span>
            </div>

            <div className="mt-6 space-y-3">
              {[
                { time: "09:00", service: "Corte", duration: "45 min" },
                { time: "10:30", service: "Barba", duration: "30 min" },
                { time: "14:00", service: "Corte + barba", duration: "1h 15min" },
              ].map((item, index) => (
                <div
                  key={item.time}
                  className="grid grid-cols-[42px_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[48px_minmax(0,1fr)]"
                >
                  <span className="text-xs font-semibold text-muted-foreground">{item.time}</span>
                  <div
                    className={cn(
                      "rounded-lg border border-border/70 bg-secondary/60 p-3",
                      index === 0 && "border-primary/30 bg-primary/10",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold sm:text-sm">
                        {item.service}
                      </span>
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {item.duration}
                      </span>
                    </div>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-background/70">
                      <div
                        className={cn(
                          "h-full rounded-full bg-primary/60",
                          index === 0 ? "w-3/4" : index === 1 ? "w-1/2" : "w-full",
                        )}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center gap-2 rounded-lg border border-border/70 bg-background/50 px-3 py-2.5 text-[10px] text-muted-foreground sm:text-xs">
              <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
              Horários organizados por disponibilidade
            </div>
          </div>
        </div>
      </div>

      <div className="landing-float absolute -bottom-5 -left-3 flex items-center gap-3 rounded-xl border border-primary/25 bg-popover px-4 py-3 shadow-xl sm:-left-8">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
          <CalendarCheck2 className="size-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs font-semibold">Agenda sob controle</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Gestão em um só lugar</p>
        </div>
      </div>
    </div>
  );
}

function MarketingHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/90 backdrop-blur-xl">
      <div className="mx-auto flex h-[76px] max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8">
        <a href="#inicio" aria-label="BarberCircuit — início" onClick={() => setOpen(false)}>
          <Logo />
        </a>

        <nav className="hidden items-center gap-8 lg:flex" aria-label="Navegação principal">
          {navigation.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 sm:flex">
          <Button asChild variant="ghost" className="rounded-full px-5">
            <Link to="/auth" search={{ redirect: "/painel" }}>
              Entrar
            </Link>
          </Button>
          <SignupButton className="h-10 px-5" />
        </div>

        <button
          type="button"
          className="grid size-11 place-items-center rounded-full border border-border text-foreground sm:hidden"
          aria-label={open ? "Fechar menu" : "Abrir menu"}
          aria-expanded={open}
          aria-controls="menu-mobile"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open && (
        <div
          id="menu-mobile"
          className="border-t border-border/60 bg-background px-5 pb-6 pt-3 sm:hidden"
        >
          <nav className="flex flex-col" aria-label="Navegação para celular">
            {navigation.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="flex min-h-12 items-center justify-between border-b border-border/50 text-sm font-medium text-muted-foreground"
                onClick={() => setOpen(false)}
              >
                {item.label}
                <ChevronRight className="size-4 text-primary" aria-hidden="true" />
              </a>
            ))}
            <Link
              to="/privacidade"
              className="flex min-h-12 items-center justify-between border-b border-border/50 text-sm font-medium text-muted-foreground"
              onClick={() => setOpen(false)}
            >
              Política de Privacidade
              <ChevronRight className="size-4 text-primary" aria-hidden="true" />
            </Link>
            <Link
              to="/termos"
              className="flex min-h-12 items-center justify-between border-b border-border/50 text-sm font-medium text-muted-foreground"
              onClick={() => setOpen(false)}
            >
              Termos de Uso
              <ChevronRight className="size-4 text-primary" aria-hidden="true" />
            </Link>
          </nav>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button asChild variant="outline" className="h-12 rounded-full">
              <Link to="/auth" search={{ redirect: "/painel" }}>
                Entrar
              </Link>
            </Button>
            <SignupButton className="px-3" />
          </div>
        </div>
      )}
    </header>
  );
}

export function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground">
      <a
        href="#conteudo"
        className="fixed left-4 top-3 z-[60] -translate-y-20 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus:translate-y-0"
      >
        Ir para o conteúdo
      </a>
      <MarketingHeader />

      <main id="conteudo">
        <section id="inicio" className="landing-hero relative scroll-mt-24">
          <div className="landing-grid absolute inset-0 -z-10" aria-hidden="true" />
          <div className="mx-auto grid max-w-[1200px] items-center gap-16 px-5 pb-24 pt-16 sm:px-8 sm:pt-24 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-12 lg:pb-32 lg:pt-28">
            <div className="landing-reveal">
              <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/5 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Gestão feita para barbearias
              </div>
              <h1 className="max-w-[680px] text-balance text-[3.25rem] font-semibold leading-[0.96] sm:text-7xl lg:text-[5.15rem]">
                Sua barbearia <span className="text-gold">sempre conectada.</span>
              </h1>
              <p className="mt-5 text-sm font-semibold tracking-wide text-primary sm:text-base">
                Sua barbearia organizada. Sua agenda sob controle.
              </p>
              <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
                Organize seus agendamentos, gerencie seus barbeiros, acompanhe seus clientes e tenha
                o controle da sua barbearia em um só lugar.
              </p>
              <div className="mt-9 flex flex-col gap-3 min-[420px]:flex-row">
                <SignupButton className="w-full min-[420px]:w-auto" />
                <Button
                  asChild
                  variant="outline"
                  className="h-12 w-full rounded-full border-border/80 bg-transparent px-6 min-[420px]:w-auto"
                >
                  <a href="#funcionalidades">
                    Conhecer funcionalidades
                    <ChevronRight aria-hidden="true" />
                  </a>
                </Button>
              </div>
              <p className="mt-4 text-sm font-medium text-primary">
                Teste grátis por 14 dias • Sem cartão de crédito • Cancele quando quiser
              </p>
              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <Check className="size-3.5 text-primary" /> Acesso pelo navegador
                </span>
                <span className="inline-flex items-center gap-2">
                  <Check className="size-3.5 text-primary" /> Para celular e computador
                </span>
              </div>
            </div>

            <div className="landing-reveal landing-delay-2 pb-5 lg:pb-0">
              <DashboardPreview />
            </div>
          </div>
        </section>

        <section aria-label="Recursos disponíveis" className="border-y border-border/70 bg-card/35">
          <div className="mx-auto grid max-w-[1200px] grid-cols-2 px-5 sm:px-8 md:grid-cols-3 xl:grid-cols-6">
            {benefits.map(({ icon: Icon, label, description }, index) => (
              <div
                key={label}
                className={cn(
                  "flex min-h-32 flex-col justify-center gap-3 border-border/60 py-6 pr-3",
                  index % 2 === 0 && "border-r",
                  index >= 2 && "border-t md:border-t-0",
                  index >= 3 && "md:border-t xl:border-t-0",
                  index % 3 !== 0 && "md:border-l md:pl-5",
                  index > 0 && "xl:border-l xl:pl-5",
                )}
              >
                <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold leading-5 text-secondary-foreground">
                    {label}
                  </p>
                  <p className="mt-1 text-[11px] leading-4 text-muted-foreground">{description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="funcionalidades" className="scroll-mt-24 px-5 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-[1200px]">
            <SectionHeading
              eyebrow="Tudo no lugar certo"
              title="Ferramentas para a rotina, não apenas uma agenda."
              description="Do primeiro cadastro ao fechamento de um atendimento, cada recurso ajuda você a enxergar e administrar a operação da barbearia."
            />

            <div className="mt-14 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {features.map(({ icon: Icon, number, title, description, detail }) => (
                <article
                  key={title}
                  className="landing-card group relative flex min-h-[310px] flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/60 p-7"
                >
                  <div className="flex items-start justify-between">
                    <span className="grid size-12 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary transition-colors group-hover:bg-primary/15">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="font-display text-2xl text-muted-foreground/45">{number}</span>
                  </div>
                  <h3 className="mt-7 font-sans text-xl font-semibold">{title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>
                  <p className="mt-auto border-t border-border/60 pt-5 text-xs leading-5 text-primary/90">
                    {detail}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="como-funciona"
          className="scroll-mt-24 border-y border-border/70 bg-card/30 px-5 py-24 sm:px-8 sm:py-28"
        >
          <div className="mx-auto max-w-[1200px]">
            <SectionHeading
              eyebrow="Como funciona"
              title="Em apenas três passos simples."
              description="Você configura a operação no seu ritmo e mantém as informações da barbearia em um único ambiente."
            />
            <ol className="mt-14 grid gap-5 lg:grid-cols-3">
              {steps.map((step, index) => (
                <li
                  key={step.number}
                  className="relative rounded-2xl border border-border/70 bg-background/60 p-7 sm:p-8"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-5xl font-semibold text-gold">
                      {step.number}
                    </span>
                    {index < steps.length - 1 && (
                      <ArrowRight
                        className="hidden size-5 text-primary/45 lg:block"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <h3 className="mt-8 font-sans text-xl font-semibold">{step.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{step.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="px-5 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto grid max-w-[1200px] items-center gap-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-20">
            <div>
              <SectionHeading
                eyebrow="Sua vitrine de horários"
                title="Um link com a identidade da sua barbearia."
                description="Compartilhe sua página pública e ofereça uma jornada clara: o cliente escolhe o serviço, o profissional e o melhor horário disponível."
              />
              <ul className="mt-8 space-y-4">
                {[
                  "Página exclusiva para cada barbearia",
                  "Serviços, preços e profissionais organizados",
                  "Horários livres atualizados conforme a disponibilidade real",
                  "Acesso rápido com Google ou e-mail na confirmação",
                ].map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3 text-sm leading-6 text-secondary-foreground"
                  >
                    <span className="mt-1 grid size-5 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                      <Check className="size-3" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-xs leading-5 text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                Seus clientes consultam horários livres em tempo real e agendam em menos de 1 minuto, direto pelo celular e com confirmação rápida via Google ou e-mail.
              </div>
            </div>

            <div className="relative">
              <div className="overflow-hidden rounded-2xl border border-primary/20 bg-card">
                <img
                  src="/images/barbershop.jpg"
                  alt="Interior elegante de uma barbearia com cadeiras e espelhos"
                  width="1536"
                  height="1024"
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-background via-background/25 to-transparent"
                  aria-hidden="true"
                />
                <div className="absolute inset-x-5 bottom-5 rounded-xl border border-primary/25 bg-popover/95 p-5 shadow-2xl backdrop-blur-md sm:inset-x-8 sm:bottom-8 sm:p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                        Página pública
                      </p>
                      <p className="mt-1 truncate text-sm font-semibold">/b/sua-barbearia</p>
                    </div>
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold text-primary-foreground">
                      <Link2 className="size-4" />
                    </span>
                  </div>
                  <div className="mt-5 grid grid-cols-3 gap-2">
                    {["Serviço", "Profissional", "Horário"].map((item, index) => (
                      <div
                        key={item}
                        className="rounded-lg border border-border/70 bg-background/60 px-2 py-3 text-center"
                      >
                        <span className="mx-auto grid size-5 place-items-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
                          {index + 1}
                        </span>
                        <p className="mt-2 text-[10px] text-muted-foreground sm:text-xs">{item}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div
                className="absolute -right-5 -top-5 -z-10 size-32 rounded-full border border-primary/20"
                aria-hidden="true"
              />
            </div>
          </div>
        </section>

        <section className="border-y border-border/70 bg-card/30 px-5 py-24 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-[1200px]">
            <SectionHeading
              eyebrow="Por que escolher o BarberCircuit?"
              title="Mais controle, mais organização."
              description="Uma visão completa da rotina da sua barbearia, com ferramentas que trabalham juntas para facilitar sua gestão."
            />
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {differentiators.map(({ icon: Icon, title, description }) => (
                <article
                  key={title}
                  className="rounded-2xl border border-border/70 bg-background/60 p-6"
                >
                  <span className="grid size-11 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 font-sans text-base font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="planos"
          className="scroll-mt-24 border-y border-border/70 bg-card/30 px-5 py-24 sm:px-8 sm:py-28"
        >
          <div className="mx-auto max-w-[1200px]">
            <div className="mx-auto max-w-2xl text-center">
              <p className="mb-4 flex items-center justify-center gap-3 text-xs font-bold uppercase tracking-[0.22em] text-primary">
                <span className="h-px w-8 bg-primary" aria-hidden="true" />
                Planos e preços
                <span className="h-px w-8 bg-primary" aria-hidden="true" />
              </p>
              <h2 className="text-balance text-4xl font-semibold leading-[1.05] sm:text-5xl">
                Gestão completa por um preço simples.
              </h2>
              <p className="mt-5 text-base leading-7 text-muted-foreground">
                Escolha a forma de pagamento que combina com sua barbearia. Todos os recursos já estão inclusos.
              </p>
              <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-full border border-primary/20 bg-primary/5 px-4 py-2 text-xs font-medium text-secondary-foreground">
                <span className="inline-flex items-center gap-2">
                  <Check className="size-3.5 text-primary" aria-hidden="true" />
                  14 dias grátis
                </span>
                <span className="text-border" aria-hidden="true">•</span>
                <span>Sem cartão de crédito</span>
                <span className="text-border" aria-hidden="true">•</span>
                <span>Ativação imediata</span>
              </div>
            </div>

            <div className="mx-auto mt-14 grid max-w-5xl items-stretch gap-5 lg:grid-cols-2">
              <article className="flex flex-col rounded-2xl border border-border/70 bg-background/70 p-7 sm:p-8">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">
                    Mensal
                  </p>
                  <h3 className="mt-3 font-sans text-2xl font-semibold">Flexibilidade para sua rotina.</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Ideal para quem quer flexibilidade, sem fidelidade.
                  </p>
                  <div className="mt-7 flex items-baseline gap-2">
                    <span className="text-4xl font-semibold tracking-tight">R$ 59,90</span>
                    <span className="text-sm text-muted-foreground">/ mês</span>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Cobrança mensal via Pix.</p>
                </div>
                <div className="my-7 h-px bg-border/70" />
                <p className="text-sm font-semibold">Tudo incluso:</p>
                <ul className="mt-4 flex-1 space-y-3">
                  {[
                    "Link exclusivo de agendamento online",
                    "Confirmação rápida com Google ou e-mail",
                    "Gestão de equipe, barbeiros e comissões",
                    "Controle financeiro, fluxo de caixa e relatórios",
                    "Agenda inteligente com bloqueio de conflitos",
                    "Clientes e agendamentos ilimitados",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-3 text-sm leading-6 text-secondary-foreground">
                      <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
                <SignupButton className="mt-8 w-full" />
                <p className="mt-3 text-center text-xs text-muted-foreground">
                  Experimente por 14 dias grátis.
                </p>
              </article>

              <article className="relative flex flex-col overflow-hidden rounded-2xl border border-primary/50 bg-card p-7 shadow-xl shadow-primary/5 sm:p-8">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/40 via-gold to-primary/40" aria-hidden="true" />
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                    Anual
                  </p>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                    <Sparkles className="size-3" aria-hidden="true" />
                    Recomendado
                  </span>
                </div>
                <h3 className="mt-3 font-sans text-2xl font-semibold">Mais economia o ano todo.</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Tenha todos os recursos com o melhor custo-benefício.
                </p>
                <div className="mt-5 inline-flex w-fit rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">
                  2 meses grátis (Economize 16%)
                </div>
                <div className="mt-5 flex items-baseline gap-2">
                  <span className="text-4xl font-semibold tracking-tight">R$ 599,00</span>
                  <span className="text-sm text-muted-foreground">/ ano</span>
                </div>
                <p className="mt-1 text-sm font-medium text-primary">
                  Equivale a R$ 49,92 por mês.
                </p>
                <p className="mt-2 text-xs text-muted-foreground">Cobrança anual única via Pix.</p>
                <div className="my-7 h-px bg-border/70" />
                <p className="text-sm font-semibold">Tudo incluso:</p>
                <ul className="mt-4 flex-1 space-y-3">
                  {[
                    "Link exclusivo de agendamento online",
                    "Confirmação rápida com Google ou e-mail",
                    "Gestão de equipe, barbeiros e comissões",
                    "Controle financeiro, fluxo de caixa e relatórios",
                    "Agenda inteligente com bloqueio de conflitos",
                    "Clientes e agendamentos ilimitados",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-3 text-sm leading-6 text-secondary-foreground">
                      <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
                <SignupButton className="mt-8 w-full" />
                <p className="mt-3 text-center text-xs text-muted-foreground">
                  Experimente por 14 dias grátis.
                </p>
              </article>
            </div>

            <p className="mx-auto mt-8 max-w-2xl text-center text-xs leading-5 text-muted-foreground">
              Os dois formatos incluem 14 dias de teste grátis com acesso completo. Cadastre-se sem cartão de crédito e ative sua barbearia imediatamente.
            </p>
          </div>
        </section>

        <section
          id="faq"
          className="scroll-mt-24 border-t border-border/70 bg-card/30 px-5 py-24 sm:px-8 sm:py-28"
        >
          <div className="mx-auto grid max-w-[1080px] gap-12 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] lg:gap-20">
            <SectionHeading
              eyebrow="Perguntas frequentes"
              title="Antes de começar, vale saber."
              description="Respostas diretas sobre o acesso e os recursos disponíveis hoje no BarberCircuit."
            />
            <Accordion type="single" collapsible className="w-full">
              {faqs.map((faq, index) => (
                <AccordionItem
                  key={faq.question}
                  value={`item-${index}`}
                  className="border-border/70"
                >
                  <AccordionTrigger className="min-h-16 py-5 font-sans text-base font-semibold hover:text-primary hover:no-underline">
                    {faq.question}
                  </AccordionTrigger>
                  <AccordionContent className="max-w-xl pb-6 text-sm leading-6 text-muted-foreground">
                    {faq.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        <section className="px-5 py-24 sm:px-8 sm:py-32">
          <div className="landing-cta relative mx-auto max-w-[1200px] overflow-hidden rounded-3xl border border-primary/25 bg-card px-6 py-16 text-center sm:px-12 sm:py-20">
            <div className="landing-grid absolute inset-0 opacity-60" aria-hidden="true" />
            <div className="relative">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
                <Scissors className="size-6" aria-hidden="true" />
              </span>
              <h2 className="mx-auto mt-7 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] sm:text-6xl">
                Sua próxima rotina começa com uma barbearia{" "}
                <span className="text-gold">bem organizada.</span>
              </h2>
              <p className="mx-auto mt-6 max-w-xl text-base leading-7 text-muted-foreground">
                Crie sua conta de proprietário e experimente 14 dias de acesso completo ao BarberCircuit, sem cadastrar cartão de crédito.
              </p>
              <div className="mt-9 flex flex-col items-center justify-center gap-4 sm:flex-row">
                <SignupButton className="w-full sm:w-auto" />
                <Button
                  asChild
                  variant="link"
                  className="h-12 text-secondary-foreground hover:text-primary"
                >
                  <Link to="/auth" search={{ redirect: "/painel" }}>
                    Já tenho uma conta
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70 px-5 py-8 sm:px-8">
        <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-6 sm:flex-row">
          <a href="#inicio" aria-label="Voltar ao início">
            <Logo />
          </a>
          <p className="order-last text-center text-xs text-muted-foreground sm:order-none">
            Gestão profissional para a sua barbearia.
          </p>
          <nav className="flex flex-wrap items-center justify-center gap-5 text-sm" aria-label="Links do rodapé">
            <Link
              to="/privacidade"
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              Política de Privacidade
            </Link>
            <Link
              to="/auth"
              search={{ redirect: "/painel" }}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              Entrar
            </Link>
            <Link
              to="/auth"
              search={ownerSignupSearch}
              className="font-semibold text-primary transition-colors hover:text-primary-glow"
            >
              Começar agora
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
