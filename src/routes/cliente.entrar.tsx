import { useState } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { CustomerAccountAccess } from "@/components/customer/CustomerAccountAccess";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/barber/ui";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/cliente/entrar")({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect:
      typeof search["redirect"] === "string" &&
      search["redirect"].startsWith("/") &&
      !search["redirect"].startsWith("//")
        ? search["redirect"]
        : "/minha-conta",
  }),
  beforeLoad: async ({ search }) => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: search.redirect, replace: true });
  },
  head: () => ({
    meta: [
      { title: "Conta do cliente — BarberCircuit" },
      { name: "description", content: "Entre ou crie sua conta global BarberCircuit." },
      { property: "og:title", content: "Conta do cliente — BarberCircuit" },
      { property: "og:description", content: "Entre ou crie sua conta global BarberCircuit." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CustomerSignIn,
});

function CustomerSignIn() {
  const { redirect: destination } = Route.useSearch();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <section className="panel w-full max-w-md p-6 sm:p-8">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        <h1 className="text-center text-2xl font-semibold">Sua conta BarberCircuit</h1>
        <p className="mb-6 mt-2 text-center text-sm text-muted-foreground">
          Use a mesma conta para agendar em diferentes barbearias e consultar seus horários.
        </p>
        <CustomerAccountAccess
          user={null}
          customerName={name}
          setCustomerName={setName}
          customerPhone={phone}
          setCustomerPhone={setPhone}
          googleDestination={destination}
          onAuthenticated={() => navigate({ to: destination, replace: true })}
          onSignOut={() => undefined}
        />
        <Button variant="ghost" className="mt-4 w-full" onClick={() => window.history.back()}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Voltar
        </Button>
      </section>
    </main>
  );
}
