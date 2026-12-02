import { createFileRoute } from "@tanstack/react-router";

import { LandingPage } from "@/components/marketing/LandingPage";

const pageTitle = "BarberCircuit — Sua barbearia sempre conectada.";
const pageDescription =
  "Organize agendamentos, clientes, equipe, serviços e faturamento da sua barbearia em uma só plataforma, com agenda inteligente e reservas online.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: pageTitle },
      { name: "description", content: pageDescription },
      { name: "robots", content: "index, follow" },
      { property: "og:title", content: pageTitle },
      { property: "og:description", content: pageDescription },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "pt_BR" },
      { property: "og:site_name", content: "BarberCircuit" },
      { property: "og:url", content: "https://barbercircuit.lovable.app/" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: pageTitle },
      { name: "twitter:description", content: pageDescription },
    ],
    links: [{ rel: "canonical", href: "https://barbercircuit.lovable.app/" }],
  }),
  component: LandingPage,
});
