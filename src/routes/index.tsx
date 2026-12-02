import { createFileRoute } from "@tanstack/react-router";

import { LandingPage } from "@/components/marketing/LandingPage";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BarberCircuit — Gestão e agendamento para barbearias" },
      {
        name: "description",
        content:
          "Organize a agenda, os clientes, a equipe, os serviços e o financeiro da sua barbearia com agendamento online e relatórios em uma única plataforma.",
      },
      {
        property: "og:title",
        content: "BarberCircuit — Sua barbearia organizada. Sua agenda sob controle.",
      },
      {
        property: "og:description",
        content:
          "Agendamento online, gestão de clientes, equipe, serviços e relatórios financeiros para a rotina da sua barbearia.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://barbercircuit.lovable.app/" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://barbercircuit.lovable.app/" }],
  }),
  component: LandingPage,
});
