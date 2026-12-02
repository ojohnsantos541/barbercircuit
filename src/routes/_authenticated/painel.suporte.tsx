import { createFileRoute } from "@tanstack/react-router";
import { AlertCircle, CalendarDays, CircleHelp, Clock3, LifeBuoy, MessageCircle, ShieldCheck, Wrench } from "lucide-react";
import { PageHeader, Panel } from "@/components/barber/ui";

export const Route = createFileRoute("/_authenticated/painel/suporte")({
  head: () => ({
    meta: [
      { title: "Suporte — BarberCircuit" },
      { name: "description", content: "Central de suporte da sua barbearia." },
    ],
  }),
  component: SupportPage,
});

const topics = [
  { title: "Agendamentos", description: "Dúvidas, conflitos ou problemas na agenda.", icon: CalendarDays },
  { title: "Problemas técnicos", description: "Erros, lentidão ou recursos que não funcionam.", icon: Wrench },
  { title: "Conta e acesso", description: "Ajuda com login, cadastro e configurações.", icon: ShieldCheck },
  { title: "Dúvidas gerais", description: "Orientações sobre como usar o BarberCircuit.", icon: CircleHelp },
];

function SupportPage() {
  return (
    <div className="space-y-6">
      <PageHeader demo={false} title="Central de suporte" subtitle="Estamos preparando um atendimento mais próximo para sua barbearia." />

      <section className="rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <LifeBuoy className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold">Seu suporte, em um só lugar</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Em breve você poderá abrir solicitações, acompanhar cada atendimento e conversar com nossa equipe sem sair do painel.
            </p>
            <span className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background px-3 py-1 text-xs font-medium text-primary">
              <Clock3 className="size-3.5" /> Central em implantação
            </span>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3">
          <h2 className="font-display text-lg font-semibold">Como podemos ajudar?</h2>
          <p className="mt-1 text-sm text-muted-foreground">Escolha o assunto para conhecer os tipos de atendimento previstos.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {topics.map(({ title, description, icon: Icon }) => (
            <article key={title} className="panel flex items-start gap-3 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-foreground">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-semibold">{title}</h3>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <Panel title="Meus chamados">
        <div className="flex flex-col items-center px-4 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-secondary text-muted-foreground">
            <MessageCircle className="size-5" aria-hidden="true" />
          </span>
          <h3 className="mt-3 text-sm font-semibold">Nenhum chamado por enquanto</h3>
          <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
            Quando a Central de Suporte estiver ativa, seus pedidos e todo o histórico de conversas aparecerão aqui.
          </p>
        </div>
      </Panel>

      <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Esta é uma prévia visual. A abertura de chamados e o envio de mensagens ainda não estão habilitados; nenhum formulário será enviado ou dado será salvo nesta etapa.
        </p>
      </div>
    </div>
  );
}
