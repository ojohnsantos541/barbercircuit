import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/barber/ui";
import { supabase } from "@/integrations/supabase/client";

type OwnerGoogleStatus =
  | "loading"
  | "provider-error"
  | "session-error"
  | "shop-query-error"
  | "unexpected-error";

function safeErrorDetails(error: unknown) {
  if (typeof error !== "object" || error === null) return {};
  const value = error as { code?: unknown; status?: unknown };
  return {
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    ...(typeof value.status === "number" ? { status: value.status } : {}),
  };
}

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
  const [status, setStatus] = useState<OwnerGoogleStatus>("loading");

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
        console.warn("[owner-google] OAuth provider returned an error", {
          errorCode: params.get("error_code") ?? query.get("error_code") ?? "unknown",
        });
        if (active) setStatus("provider-error");
        return;
      }

      try {
        const { data, error: authError } = await supabase.auth.getUser();
        if (!active) return;
        if (authError || !data.user) {
          console.error("[owner-google] Auth session could not be recovered", {
            ...safeErrorDetails(authError),
            hasUser: Boolean(data.user),
          });
          setStatus("session-error");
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
          console.error("[owner-google] Barbershop ownership lookup failed", {
            ...safeErrorDetails(shopError),
          });
          setStatus("shop-query-error");
          return;
        }

        await navigate({
          to: shop ? "/painel" : "/painel/configuracoes",
          replace: true,
        });
      } catch (error) {
        console.error("[owner-google] Unexpected callback failure", {
          ...safeErrorDetails(error),
        });
        if (active) setStatus("unexpected-error");
      }
    }

    void finishSignIn();
    return () => {
      active = false;
    };
  }, [navigate]);

  const diagnosticMessage: Record<Exclude<OwnerGoogleStatus, "loading">, string> = {
    "provider-error": "O Google recusou ou interrompeu a autorização (OWNER_GOOGLE_PROVIDER).",
    "session-error": "O Google retornou, mas a sessão não foi recuperada (OWNER_GOOGLE_SESSION).",
    "shop-query-error": "A sessão foi recuperada, mas a consulta da barbearia falhou (OWNER_GOOGLE_SHOP_QUERY).",
    "unexpected-error": "Ocorreu uma falha inesperada ao finalizar o acesso (OWNER_GOOGLE_UNEXPECTED).",
  };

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
            <p className="text-xs text-muted-foreground" data-testid="owner-google-diagnostic">
              {diagnosticMessage[status]}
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
