import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CustomerAccountAccess } from "@/components/customer/CustomerAccountAccess";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/barber/ui";
import { supabase } from "@/integrations/supabase/client";
import { customerOAuthDestination } from "@/lib/customer-google-auth";

export const Route = createFileRoute("/auth_/google")({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: customerOAuthDestination(search["redirect"]),
  }),
  head: () => ({
    meta: [
      { title: "Acesso com Google — BarberCircuit" },
      {
        name: "description",
        content: "Conclua o acesso à sua conta de cliente BarberCircuit com Google.",
      },
      { property: "og:title", content: "Acesso com Google — BarberCircuit" },
      {
        property: "og:description",
        content: "Conclua seu acesso e volte ao agendamento da barbearia.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CustomerGoogleCallback,
});

export function CustomerGoogleCallback() {
  const { redirect: destination } = Route.useSearch();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    async function finishSignIn() {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const query = new URLSearchParams(window.location.search);
      if (
        params.has("error") ||
        params.has("error_code") ||
        query.has("error") ||
        query.has("error_code")
      ) {
        if (active) setError(true);
        return;
      }
      try {
        const { data, error: authError } = await supabase.auth.getUser();
        if (!active) return;
        if (authError || !data.user) {
          setError(true);
          return;
        }
        const fullName = data.user.user_metadata?.["full_name"];
        const whatsApp = data.user.user_metadata?.["whatsapp"];
        const savedName = typeof fullName === "string" ? fullName : "";
        const savedPhone = typeof whatsApp === "string" ? whatsApp : "";
        setName(savedName);
        setPhone(savedPhone);
        setUser(data.user);
        if (savedName.trim().length >= 2 && /^(?:\+55)?\d{10,11}$/.test(savedPhone)) {
          await navigate({ to: destination, replace: true });
        }
      } catch {
        if (active) setError(true);
      }
    }
    void finishSignIn();
    return () => {
      active = false;
    };
  }, [destination, navigate]);

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <section className="panel w-full max-w-md space-y-6 p-6 sm:p-8">
        <div className="flex justify-center">
          <Logo />
        </div>
        <h1 className="text-center text-2xl font-semibold">Sua conta BarberCircuit</h1>
        {error ? (
          <>
            <p role="alert" className="text-sm text-destructive">
              Não foi possível concluir o acesso com Google. Tente novamente ou entre com e-mail e
              senha.
            </p>
            <Button asChild className="w-full">
              <Link to="/cliente/entrar" search={{ redirect: destination }}>
                Voltar ao acesso
              </Link>
            </Button>
          </>
        ) : user ? (
          <CustomerAccountAccess
            user={user}
            customerName={name}
            setCustomerName={setName}
            customerPhone={phone}
            setCustomerPhone={setPhone}
            onAuthenticated={() => {
              void navigate({ to: destination, replace: true });
            }}
            onSignOut={() => {
              void supabase.auth
                .signOut()
                .then(() =>
                  navigate({
                    to: "/cliente/entrar",
                    search: { redirect: destination },
                    replace: true,
                  }),
                );
            }}
          />
        ) : (
          <p role="status" className="text-center text-sm text-muted-foreground">
            Conectando sua conta...
          </p>
        )}
      </section>
    </main>
  );
}
