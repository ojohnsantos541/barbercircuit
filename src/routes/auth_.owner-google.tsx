import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/barber/ui";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth_/owner-google")({
  head: () => ({
    meta: [
      { title: "Acesso de proprietário com Google — BarberCircuit" },
      {
        name: "description",
        content: "Conclua o acesso da sua barbearia ao BarberCircuit com Google.",
      },
    ],
  }),
  component: OwnerGoogleCallback,
});

export function OwnerGoogleCallback() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "error">("loading");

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
        if (active) setStatus("error");
        return;
      }

      try {
        const { data, error: authError } = await supabase.auth.getUser();
        if (!active) return;
        if (authError || !data.user) {
          setStatus("error");
          return;
        }

        if (data.user.email?.trim().toLowerCase() === "barbercircuit@gmail.com") {
          await navigate({ to: "/admin", replace: true });
          return;
        }

        const { data: shop, error: shopError } = await supabase
          .from("barbershops")
          .select("id")
          .eq("owner_user_id", data.user.id)
          .maybeSingle();

        if (!active) return;
        if (shopError) {
          setStatus("error");
          return;
        }

        await navigate({
          to: shop ? "/painel" : "/painel/configuracoes",
          replace: true,
        });
      } catch {
        if (active) setStatus("error");
      }
    }

    void finishSignIn();
    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <section className="panel w-full max-w-md space-y-6 p-6 text-center sm:p-8">
        <div className="flex justify-center">
          <Logo />
        </div>
        <h1 className="text-2xl font-semibold">Acesso da sua barbearia</h1>
        {status === "loading" ? (
          <p role="status" className="text-sm text-muted-foreground">
            Conectando sua conta e verificando sua barbearia...
          </p>
        ) : (
          <>
            <p role="alert" className="text-sm text-destructive">
              Não foi possível concluir o acesso com Google. Tente novamente ou entre com e-mail e senha.
            </p>
            <Button asChild className="w-full">
              <Link to="/auth" search={{ mode: "cadastrar", redirect: "/painel" }}>
                Voltar ao cadastro e login
              </Link>
            </Button>
          </>
        )}
      </section>
    </main>
  );
}
