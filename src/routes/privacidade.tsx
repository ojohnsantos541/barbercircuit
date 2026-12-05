import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Mail, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/barber/ui";

export const Route = createFileRoute("/privacidade")({
  head: () => ({
    meta: [
      { title: "Política de Privacidade — BarberCircuit" },
      {
        name: "description",
        content:
          "Saiba como o BarberCircuit coleta, utiliza, armazena e protege dados pessoais.",
      },
      { name: "robots", content: "index, follow" },
    ],
  }),
  component: PrivacyPolicyPage,
});

const sections = [
  {
    title: "1. Quem somos e a quem esta política se aplica",
    paragraphs: [
      "O BarberCircuit é uma plataforma online de gestão para barbearias, com recursos de cadastro, organização de equipes e serviços, agenda e agendamento online. Esta política explica como os dados pessoais são tratados quando proprietários de barbearias, profissionais e clientes utilizam a plataforma.",
      "O responsável pela operação do BarberCircuit, neste momento como pessoa física, é Johnny Firmino de Souza Santos. No tratamento de dados necessário à administração da própria plataforma, como cadastro de contas, autenticação, segurança e suporte geral, o BarberCircuit define as finalidades e atua como controlador. Já nas informações de clientes e agendamentos usados pela barbearia para organizar e prestar seus próprios atendimentos, a barbearia é, em regra, quem define a finalidade do tratamento; o BarberCircuit trata essas informações para fornecer a plataforma, conforme a configuração e as instruções aplicáveis. Os papéis podem variar conforme a operação concreta.",
    ],
  },
  {
    title: "2. Quais dados podemos tratar",
    paragraphs: [
      "Dados de cadastro e conta: nome, endereço de e-mail, telefone informado pelo usuário e informações básicas de perfil fornecidas durante o cadastro ou recebidas do provedor de autenticação escolhido.",
      "Dados da barbearia: nome, endereço, telefone, link público, logotipo e outras informações comerciais que o responsável pela barbearia decidir cadastrar. Também podem ser armazenadas imagens dos serviços oferecidos pela barbearia.",
      "Dados de agendamento: barbearia escolhida, serviço, profissional, data, horário, status da reserva e informações necessárias para identificar e administrar o atendimento.",
      "Dados de suporte e comunicação: conteúdo das mensagens enviadas ao suporte e arquivos que o usuário decidir anexar a um chamado. Os anexos de suporte são armazenados em área privada. Eles podem ser visualizados pela equipe administrativa autorizada do BarberCircuit quando necessário para analisar e responder ao chamado, mediante verificação de acesso.",
      "Dados técnicos essenciais: informações de sessão e autenticação, registros técnicos e dados necessários para proteger, manter e diagnosticar o funcionamento da plataforma.",
    ],
  },
  {
    title: "3. Como utilizamos os dados",
    paragraphs: [
      "Utilizamos os dados para criar e administrar contas; autenticar usuários; permitir que barbearias configurem seus serviços, profissionais e horários; realizar e administrar agendamentos; apresentar ao cliente seu histórico; enviar mensagens operacionais, como confirmação de cadastro e recuperação de senha; atender solicitações de suporte; prevenir fraudes e acessos indevidos; e cumprir obrigações legais.",
      "A base legal é definida de acordo com cada finalidade, e não de forma genérica para todos os dados. O tratamento necessário para criar e manter a conta, disponibilizar recursos contratados e realizar agendamentos poderá se fundamentar na execução de contrato ou em procedimentos preliminares solicitados pelo titular. Determinados registros também poderão ser tratados para cumprir obrigações legais ou regulatórias. Atividades necessárias à segurança da plataforma, prevenção de fraudes, proteção de contas e atendimento de suporte poderão, conforme o caso, fundamentar-se no legítimo interesse, após avaliação de necessidade e ponderação dos direitos e das expectativas dos titulares. O consentimento será utilizado quando for a base legal adequada para uma finalidade específica, especialmente em recursos opcionais que o exijam, e poderá ser revogado nos termos da lei. A barbearia, como controladora dos dados que utiliza para administrar seus próprios atendimentos, é responsável por definir, avaliar e documentar a base legal aplicável a essas operações.",
      "Não utilizamos os dados de autenticação do Google para acessar Gmail, contatos, arquivos ou outros conteúdos da conta Google. O login com Google serve para autenticar o usuário e receber os dados básicos de perfil autorizados na tela de consentimento."
    ],
  },
  {
    title: "4. Compartilhamento de dados",
    paragraphs: [
      "Quando um cliente realiza um agendamento, os dados necessários para organizar e prestar aquele atendimento ficam disponíveis à barbearia escolhida e aos usuários autorizados por ela, para que possam administrar a reserva e atender o cliente. A barbearia é responsável por definir como utilizará esses dados no contexto do atendimento, inclusive por orientar sua equipe e atender solicitações relacionadas às atividades que realiza. O BarberCircuit fornece a infraestrutura tecnológica e não deve ser entendido como substituto das responsabilidades próprias da barbearia.",
      "Podemos utilizar fornecedores de tecnologia para operar a plataforma, incluindo Supabase, para autenticação, banco de dados e armazenamento; Resend, para envio de e-mails transacionais; Google, quando o usuário escolhe autenticar-se com Google; e provedores de hospedagem e infraestrutura. Esses fornecedores tratam dados conforme as funções contratadas e suas próprias condições e compromissos de proteção de dados.",
      "O projeto Supabase utilizado pelo BarberCircuit está configurado na região us-west-2 (Oregon, Estados Unidos). Nessa infraestrutura são armazenados dados da plataforma e arquivos enviados ou cadastrados pelos usuários, incluindo imagens de serviços, logotipos de barbearias e anexos de suporte. As imagens de serviços e os logotipos ficam em armazenamento configurado como público: isso significa que o conteúdo pode ser acessado por quem obtiver o respectivo endereço do arquivo, não devendo ser utilizado para guardar informações sigilosas. Os anexos de suporte ficam em armazenamento privado. A equipe administrativa autorizada do BarberCircuit pode acessá-los quando necessário para analisar e responder ao chamado, mediante verificação de identidade e autorização. Portanto, os dados e arquivos armazenados nesse projeto podem estar sujeitos a armazenamento e tratamento fora do Brasil. O Resend, utilizado para envio de e-mails transacionais, informa que armazena nos Estados Unidos dados de clientes e registros relacionados ao serviço, como conteúdo de mensagens e registros de entrega. A região escolhida para o envio de e-mails, quando configurável, não significa necessariamente que os dados armazenados pelo fornecedor também estejam nessa mesma região. A aplicação também utiliza serviços de hospedagem e infraestrutura da Lovable; os termos públicos da fornecedora não garantem, de forma geral, que todos os dados transmitidos pela plataforma sejam processados ou armazenados em um país ou região específicos. Assim, não afirmamos uma localização geográfica específica para essa hospedagem. Quando houver transferência internacional, o BarberCircuit deverá observar os requisitos da LGPD e os mecanismos de proteção aplicáveis. As configurações efetivamente utilizadas e os mecanismos adotados devem ser confirmados de acordo com os contratos e serviços vigentes de cada fornecedor.",
      "As transferências internacionais serão limitadas ao que for necessário para operar os serviços e deverão observar os requisitos da LGPD e da regulamentação da Autoridade Nacional de Proteção de Dados (ANPD), inclusive a adoção de um mecanismo válido de transferência internacional quando exigido. A existência de cláusulas, certificações ou compromissos de um fornecedor não significa, por si só, que todos os requisitos aplicáveis ao BarberCircuit estejam automaticamente atendidos; os instrumentos contratuais e as salvaguardas efetivamente aplicáveis precisam ser verificados. Não vendemos dados pessoais. Também poderemos compartilhar informações quando isso for necessário para cumprir a lei, atender uma ordem válida, proteger direitos ou investigar fraude e incidentes de segurança.",
    ],
  },
  {
    title: "5. Login com Google",
    paragraphs: [
      "Se você escolher entrar ou criar uma conta usando o Google, o Google poderá compartilhar conosco informações básicas do perfil autorizadas por você, como nome, endereço de e-mail e, quando disponibilizada, foto do perfil. Utilizamos essas informações para autenticar sua conta e preencher dados básicos de cadastro.",
      "O BarberCircuit não solicita acesso ao conteúdo do Gmail, aos contatos ou aos arquivos do Google. O uso da autenticação também está sujeito às políticas e configurações da sua conta Google.",
    ],
  },
  {
    title: "6. Armazenamento, segurança e prazo de conservação",
    paragraphs: [
      "Os dados e arquivos são armazenados em serviços de infraestrutura utilizados pelo BarberCircuit. No Supabase Storage, imagens de serviços e logotipos são mantidos em buckets públicos, de modo que qualquer pessoa que tenha o endereço do arquivo poderá acessá-los; por isso, esses espaços não devem receber conteúdo sigiloso. Anexos de suporte são mantidos em bucket privado. A equipe administrativa autorizada do BarberCircuit pode visualizá-los quando necessário para analisar e responder ao chamado, após verificação de identidade e autorização. Adotamos medidas técnicas e organizacionais destinadas a proteger as informações contra acessos não autorizados, perda, alteração ou divulgação indevida. Nenhum sistema é totalmente livre de riscos, por isso não é possível garantir segurança absoluta.",
      "Não existe um prazo único de conservação aplicável a todos os dados. O período depende da categoria da informação, da finalidade, do tempo de manutenção da conta e da prestação dos serviços, dos prazos legais ou regulatórios, da prevenção de fraudes e da necessidade de estabelecer, exercer ou defender direitos. Encerrar uma conta ou deixar de utilizar a plataforma não significa necessariamente que todos os registros sejam apagados imediatamente: algumas informações poderão ser mantidas pelo período necessário para cumprir essas finalidades ou obrigações. Quando a finalidade terminar e não houver outra hipótese legal que justifique a conservação, os dados deverão ser eliminados ou anonimizados, observadas as limitações técnicas e os ciclos de retenção de cópias de segurança. Esta política não estabelece um prazo fixo em dias para cada categoria. A barbearia deve definir e aplicar os prazos relativos aos dados dos clientes pelos quais atua como controladora; solicitações dirigidas ao BarberCircuit serão avaliadas conforme o papel da plataforma e as hipóteses legais de conservação.",
    ],
  },
  {
    title: "7. Direitos dos titulares",
    paragraphs: [
      "Nos termos da Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD), você pode solicitar confirmação da existência de tratamento, acesso, correção, informação sobre compartilhamento, anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desconformidade, portabilidade quando aplicável, informações sobre consentimento e revisão de decisões automatizadas, nos limites previstos em lei.",
      "Para solicitações relacionadas à conta BarberCircuit, à segurança ou ao funcionamento da plataforma, escreva para barbercircuit@gmail.com. Para informações utilizadas pela barbearia na gestão do atendimento, você também poderá contatar diretamente a barbearia responsável. Se a solicitação chegar ao BarberCircuit e envolver dados tratados em nome da barbearia, ela poderá ser encaminhada ou depender da atuação da barbearia, conforme o caso. Poderemos solicitar informações razoáveis para confirmar sua identidade e proteger sua conta e seus dados. Algumas informações poderão ser mantidas quando houver obrigação legal ou outra base legítima para conservação.",
      "Para proprietários de barbearias, a área Configurações disponibiliza o fluxo para iniciar a exclusão da conta e da barbearia, com confirmação da senha e validação da identidade. O processamento pode remover dados operacionais e arquivos vinculados ao estabelecimento. Registros administrativos, de auditoria e de suporte poderão ser mantidos de forma minimizada ou anonimizados quando necessário para segurança, cumprimento de obrigações ou exercício regular de direitos. Se houver impedimento técnico, a execução poderá ser interrompida e exigir revisão antes de ser concluída.",
      "Para clientes que utilizam o agendamento, a área de conta atualmente permite entrar, atualizar o WhatsApp e recuperar a senha. Para solicitar a exclusão dos dados da conta BarberCircuit, entre em contato pelo e-mail barbercircuit@gmail.com. Para dados utilizados pela barbearia em seus atendimentos e agendamentos, o pedido também deve ser dirigido à própria barbearia, que avaliará a solicitação conforme suas responsabilidades e as hipóteses legais de conservação.",
    ],
  },
  {
    title: "8. Cookies e tecnologias de sessão",
    paragraphs: [
      "Atualmente, a plataforma utiliza o armazenamento local do navegador (localStorage) para manter informações da sessão de autenticação e um cookie funcional para lembrar a preferência de abrir ou recolher a barra lateral. São recursos relacionados ao funcionamento da conta e à interface, e não devem ser confundidos com cookies de publicidade. O localStorage é um mecanismo de armazenamento do navegador, não um cookie. Você pode apagar ou bloquear cookies e dados locais nas configurações do navegador; isso poderá encerrar sua sessão, exigir novo login ou redefinir preferências. Caso sejam adicionadas tecnologias não essenciais, como ferramentas de análise ou publicidade, esta política deverá ser atualizada para informar suas finalidades, categorias e formas de escolha, inclusive para obter consentimento quando exigido pela legislação.",
    ],
  },
  {
    title: "9. Dados de crianças e adolescentes",
    paragraphs: [
      "A plataforma é destinada à gestão de atividades comerciais de barbearias e não foi desenvolvida para criar contas de crianças. Caso identifique que dados de uma criança foram fornecidos de forma inadequada, entre em contato pelo canal de privacidade para que a situação seja avaliada e as medidas cabíveis sejam tomadas, observando a legislação aplicável.",
    ],
  },
  {
    title: "10. Alterações nesta política",
    paragraphs: [
      "Esta política poderá ser atualizada para refletir mudanças na plataforma, nos serviços utilizados ou na legislação. A versão vigente ficará disponível nesta página, com a data da última atualização indicada abaixo.",
    ],
  },
];

function PrivacyPolicyPage() {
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
            <ShieldCheck className="mt-1 size-6 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                Transparência e proteção de dados
              </p>
              <h1 className="mt-2 text-4xl font-semibold sm:text-5xl">
                Política de Privacidade
              </h1>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Esta política explica como o BarberCircuit trata informações pessoais ao oferecer
                seus serviços para barbearias, profissionais e clientes.
              </p>
              <p className="mt-3 text-xs text-muted-foreground">
                Última atualização: 4 de dezembro de 2026
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-9">
          {sections.map((section, index) => (
            <section key={section.title} aria-labelledby={`privacy-section-${index + 1}`}>
              <h2 id={`privacy-section-${index + 1}`} className="text-2xl font-semibold">{section.title}</h2>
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
          <div className="flex items-center gap-2 text-primary">
            <Mail className="size-5" aria-hidden="true" />
            <h2 className="text-lg font-semibold">Fale conosco sobre privacidade</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Para dúvidas, solicitações ou exercício dos seus direitos relacionados a dados
            pessoais, entre em contato:
          </p>
          <a
            href="mailto:barbercircuit@gmail.com"
            className="mt-3 inline-flex font-medium text-primary underline-offset-4 hover:underline"
          >
            barbercircuit@gmail.com
          </a>
        </section>
      </div>

      <footer className="border-t border-border/70 px-5 py-7 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} BarberCircuit. Todos os direitos reservados.
      </footer>
    </main>
  );
}
