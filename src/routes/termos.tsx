import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, FileText } from "lucide-react";
import { Logo } from "@/components/barber/ui";

export const Route = createFileRoute("/termos")({
  head: () => ({
    meta: [
      { title: "Termos de Uso — BarberCircuit" },
      {
        name: "description",
        content:
          "Conheça as condições para utilizar a plataforma BarberCircuit.",
      },
      { name: "robots", content: "index, follow" },
    ],
  }),
  component: TermsOfUsePage,
});

const sections = [
  {
    title: "1. Sobre a plataforma",
    paragraphs: [
      "O BarberCircuit é uma plataforma online destinada a apoiar a gestão de barbearias, oferecendo recursos como cadastro do estabelecimento, organização de profissionais e serviços, controle de disponibilidade, agenda, agendamentos e acompanhamento de informações operacionais.",
      "Estes Termos de Uso estabelecem condições gerais para acesso e utilização da plataforma por proprietários de barbearias, profissionais, clientes e demais usuários. Ao criar uma conta, acessar ou utilizar os recursos, você declara que leu e aceita estas condições.",
    ],
  },
  {
    title: "2. Cadastro e segurança da conta",
    paragraphs: [
      "Para utilizar recursos que exigem autenticação, o usuário deve fornecer informações verdadeiras, completas e atualizadas, manter a confidencialidade de suas credenciais e proteger o acesso ao dispositivo utilizado.",
      "Cada usuário é responsável pelas atividades realizadas em sua conta e deve comunicar ao BarberCircuit, pelo canal de suporte, qualquer suspeita de acesso não autorizado, uso indevido ou comprometimento de suas credenciais.",
      "O usuário não deve criar contas em nome de terceiros sem autorização, fornecer informações falsas ou tentar contornar mecanismos de autenticação e segurança.",
    ],
  },
  {
    title: "3. Responsabilidades das barbearias",
    paragraphs: [
      "O proprietário ou responsável pela barbearia é responsável pelas informações comerciais cadastradas, pela gestão de sua equipe, pela definição de serviços, preços, durações, horários e disponibilidade, e pela comunicação dessas informações aos seus clientes.",
      "A barbearia deve manter atualizados seus dados e sua agenda, acompanhar os agendamentos recebidos e informar aos clientes alterações, cancelamentos ou condições específicas do atendimento.",
      "No contexto dos dados pessoais utilizados pela barbearia para administrar seus próprios clientes e atendimentos, cabe à barbearia avaliar suas responsabilidades como controladora, fornecer as informações necessárias aos titulares e atender solicitações relacionadas às suas atividades, conforme a legislação aplicável.",
    ],
  },
  {
    title: "4. Responsabilidades dos clientes",
    paragraphs: [
      "O cliente deve fornecer dados corretos ao criar sua conta e realizar agendamentos, conferir as informações da reserva e comparecer ao estabelecimento na data e horário combinados.",
      "Pedidos de alteração ou cancelamento devem observar as orientações e condições informadas pela barbearia responsável pelo atendimento. O BarberCircuit disponibiliza recursos tecnológicos para organizar as reservas, mas não substitui a comunicação direta entre cliente e estabelecimento.",
    ],
  },
  {
    title: "5. Uso permitido da plataforma",
    paragraphs: [
      "O usuário concorda em utilizar o BarberCircuit de forma lícita, respeitosa e compatível com a finalidade dos serviços. É proibido utilizar a plataforma para praticar fraudes, violar direitos de terceiros, transmitir conteúdo ilícito, tentar acessar dados ou contas sem autorização, interferir no funcionamento dos sistemas ou explorar vulnerabilidades.",
      "Também não é permitido copiar, desmontar, realizar engenharia reversa ou tentar obter acesso não autorizado ao código, à infraestrutura ou aos mecanismos internos da plataforma, salvo quando a legislação expressamente permitir.",
    ],
  },
  {
    title: "6. Disponibilidade e alterações",
    paragraphs: [
      "O BarberCircuit busca manter a plataforma disponível e em funcionamento adequado, mas não garante operação ininterrupta ou livre de falhas. Podem ocorrer indisponibilidades temporárias para manutenção, atualizações, correções, falhas de fornecedores ou situações fora do controle razoável da operação.",
      "Recursos, telas e funcionalidades podem ser corrigidos, modificados, suspensos ou descontinuados para aprimorar a segurança, o desempenho ou a experiência de uso. Sempre que viável, mudanças relevantes serão comunicadas pelos canais disponíveis na plataforma.",
    ],
  },
  {
    title: "7. Dados pessoais e privacidade",
    paragraphs: [
      "O tratamento de dados pessoais durante o uso da plataforma é explicado na Política de Privacidade do BarberCircuit, disponível em /privacidade. Esse documento complementa estes Termos e descreve categorias de dados, finalidades, compartilhamentos, direitos e canais de contato.",
      "A barbearia e o BarberCircuit podem assumir responsabilidades distintas conforme a operação de tratamento realizada. O usuário deve consultar a Política de Privacidade e, quando necessário, as informações fornecidas diretamente pela barbearia.",
    ],
  },
  {
    title: "8. Propriedade intelectual",
    paragraphs: [
      "A plataforma, sua identidade visual, marcas, textos, elementos gráficos, interfaces e componentes de software pertencem ao BarberCircuit ou são utilizados mediante autorização ou licença. Estes Termos não transferem ao usuário qualquer titularidade sobre esses elementos.",
      "O usuário mantém responsabilidade pelos conteúdos e materiais que inserir na plataforma e declara possuir os direitos ou autorizações necessários para utilizá-los.",
    ],
  },
  {
    title: "9. Limitação de responsabilidade",
    paragraphs: [
      "O BarberCircuit fornece ferramentas tecnológicas de organização e gestão. A contratação e a execução dos serviços de barbearia ocorrem entre o cliente e o estabelecimento, que permanece responsável pelo atendimento, pelos preços, pela qualidade dos serviços e pelo cumprimento dos agendamentos.",
      "Na medida permitida pela legislação, o BarberCircuit não será responsável por prejuízos decorrentes de informações incorretas fornecidas pelos usuários, falhas de conexão ou dispositivos de terceiros, indisponibilidades externas ou descumprimento das obrigações próprias da barbearia ou do cliente. Esta disposição não afasta responsabilidades que não possam ser excluídas por lei.",
    ],
  },
  {
    title: "10. Suspensão e encerramento de acesso",
    paragraphs: [
      "O acesso poderá ser temporariamente limitado ou encerrado quando houver indícios de fraude, violação destes Termos, risco à segurança, uso ilícito ou determinação legal. Sempre que possível e adequado, o usuário será informado sobre a medida e seus motivos.",
      "O encerramento de uma conta e o tratamento dos dados associados seguem os procedimentos descritos na Política de Privacidade e os direitos e obrigações previstos na legislação aplicável.",
    ],
  },
  {
    title: "11. Alterações destes Termos",
    paragraphs: [
      "Estes Termos podem ser atualizados para refletir mudanças na plataforma, nos serviços ou na legislação. A versão vigente ficará disponível nesta página, com a data da última atualização. O uso continuado após a publicação de alterações representa ciência das novas condições, sem prejuízo de comunicações ou consentimentos específicos exigidos por lei.",
    ],
  },
  {
    title: "12. Contato",
    paragraphs: [
      "Em caso de dúvidas sobre estes Termos ou sobre o funcionamento da plataforma, entre em contato pelo e-mail barbercircuit@gmail.com.",
    ],
  },
];

function TermsOfUsePage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/70">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <Link to="/" aria-label="Voltar à página inicial">
            <Logo />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Voltar ao início
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="mb-10 rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <FileText className="mt-1 size-6 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                Regras de utilização
              </p>
              <h1 className="mt-2 text-4xl font-semibold sm:text-5xl">Termos de Uso</h1>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Leia as condições gerais para acessar e utilizar o BarberCircuit.
              </p>
              <p className="mt-3 text-xs text-muted-foreground">
                Última atualização: 4 de dezembro de 2026
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-9">
          {sections.map((section, index) => (
            <section key={section.title} aria-labelledby={`terms-section-${index + 1}`}>
              <h2 id={`terms-section-${index + 1}`} className="text-2xl font-semibold">
                {section.title}
              </h2>
              <div className="mt-3 space-y-3">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="text-sm leading-7 text-muted-foreground sm:text-base">
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <section className="mt-12 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h2 className="text-lg font-semibold">Documentos relacionados</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Consulte também a Política de Privacidade para entender como os dados pessoais são tratados.
          </p>
          <Link
            to="/privacidade"
            className="mt-3 inline-flex font-medium text-primary underline-offset-4 hover:underline"
          >
            Política de Privacidade
          </Link>
        </section>
      </div>

      <footer className="border-t border-border/70 px-5 py-7 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} BarberCircuit. Todos os direitos reservados.
      </footer>
    </main>
  );
}
