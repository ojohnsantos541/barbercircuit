import { useEffect, useState } from "react";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      throw redirect({ to: "/auth", search: { redirect: location.pathname } });
    }

    const { data: shop, error } = await supabase
      .from("barbershops")
      .select("id,is_active")
      .eq("owner_user_id", data.user.id)
      .maybeSingle();

    if (error) {
      throw new Error("Não foi possível verificar o status da barbearia. Atualize a página.");
    }

    if (!shop && location.pathname !== "/painel/configuracoes") {
      throw redirect({ to: "/painel/configuracoes", replace: true });
    }

    return {
      shopId: shop?.id ?? null,
      isShopInactive: shop?.is_active === false,
    };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { shopId, isShopInactive: initialInactive } = Route.useRouteContext();
  const [isShopInactive, setIsShopInactive] = useState(initialInactive);

  useEffect(() => {
    setIsShopInactive(initialInactive);
  }, [initialInactive]);

  useEffect(() => {
    if (!shopId) return;

    const channel = supabase
      .channel(`barbershop-status:${shopId}`, { config: { private: false } })
      .on("broadcast", { event: "shop_status_changed" }, (payload) => {
        setIsShopInactive(payload["is_active"] === false);
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [shopId]);

  if (isShopInactive) {
    return (
      <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
        <section className="w-full max-w-lg rounded-2xl border border-border bg-card p-7 text-center shadow-sm sm:p-9">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-destructive/10 text-destructive">
            <span className="text-2xl font-semibold" aria-hidden="true">!</span>
          </div>
          <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight">
            Barbearia aguardando ativação
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            O acesso ao painel e à página pública será liberado após a ativação pelo administrador.
            Seus clientes, agendamentos e históricos continuam preservados.
            Entre em contato com o suporte do BarberCircuit para mais informações.
          </p>
          <button
            type="button"
            onClick={async () => {
              await supabase.auth.signOut();
              window.location.assign("/auth");
            }}
            className="mt-7 inline-flex h-11 items-center justify-center rounded-xl border border-input px-5 text-sm font-medium transition-colors hover:bg-accent"
          >
            Sair da conta
          </button>
        </section>
      </main>
    );
  }

  return <Outlet />;
}
