import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { myShopQuery } from "@/lib/my-shop";
import { ShopOnboarding } from "./ShopOnboarding";
import { useState } from "react";
import { BarChart3, Calendar, CalendarClock, Crown, LayoutDashboard, LifeBuoy, Menu, Scissors, Settings, Users, UserSquare2, Wallet, X, LogOut } from "lucide-react";
import { getMyBilling } from "@/lib/billing.functions";
import { billingAccess } from "@/lib/billing-rules";
import { Button } from "@/components/ui/button";
import { Logo } from "./ui";
import { NotificationCenter } from "./NotificationCenter";

const items = [
  { to: "/painel", label: "Dashboard", icon: LayoutDashboard },
  { to: "/painel/agendamentos", label: "Agendamentos", icon: Calendar },
  { to: "/painel/clientes", label: "Clientes", icon: Users },
  { to: "/painel/servicos", label: "Serviços", icon: Scissors },
  { to: "/painel/barbeiros", label: "Barbeiros", icon: UserSquare2 },
  { to: "/painel/disponibilidade", label: "Disponibilidade", icon: CalendarClock },
  { to: "/painel/financeiro", label: "Financeiro", icon: Wallet },
  { to: "/painel/relatorios", label: "Relatórios", icon: BarChart3 },
  { to: "/painel/assinatura", label: "Assinatura", icon: Crown },
  { to: "/painel/configuracoes", label: "Configurações", icon: Settings },
  { to: "/painel/suporte", label: "Suporte", icon: LifeBuoy },
] as const;

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const { data: shop } = useQuery(myShopQuery);
  return (
    <div className="flex h-full flex-col overflow-y-auto pb-[env(safe-area-inset-bottom)]">
      <div className="px-5 py-6"><Logo /></div>
      <div className="mx-4 mb-4 rounded-lg border border-sidebar-border bg-sidebar-accent p-3">
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Barbearia</div>
        <div className="font-display text-lg font-semibold text-sidebar-accent-foreground">{shop?.name ?? "Sua barbearia"}</div>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {items.map(({ to, label, icon: Icon }) => {
          const active = to === "/painel" ? path === "/painel" || path === "/painel/" : path.startsWith(to);
          return (
            <Link key={to} to={to} preload="intent" onClick={onNavigate}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${active ? "bg-sidebar-accent text-sidebar-primary font-semibold" : "text-sidebar-foreground hover:bg-sidebar-accent/60"}`}>
              <Icon className="h-4 w-4" />{label}
              {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function AdminShell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: mine, isLoading, error } = useQuery(myShopQuery);
  const { data: billing } = useQuery({
    queryKey: ["my-billing"],
    queryFn: () => getMyBilling(),
    enabled: Boolean(mine?.id),
    staleTime: 30_000,
  });
  const trialDaysRemaining = billing?.ready && billing.subscription
    ? Math.max(0, Math.ceil((Date.parse(billing.subscription.trial_ends_at) - Date.now()) / 86_400_000))
    : null;
  const trialWarning = billing?.ready && billing.access === "trial" && trialDaysRemaining !== null && trialDaysRemaining <= 3;
  const billingExpired = billing?.ready && billing.access === "expired";
  async function signOut() {
    await qc.cancelQueries(); qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", search: { redirect: "/painel" }, replace: true });
  }
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className="flex min-h-dvh w-full">
      {!collapsed && <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-sidebar-border bg-sidebar lg:block"><Nav /></aside>}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Fechar menu" className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside role="dialog" aria-modal="true" aria-label="Menu de navegação" className="absolute inset-y-0 left-0 w-[min(20rem,88vw)] overflow-y-auto border-r border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] animate-in slide-in-from-left">
            <Button size="icon" variant="ghost" aria-label="Fechar menu" className="absolute right-3 top-6 text-muted-foreground" onClick={() => setOpen(false)}><X className="h-5 w-5" /></Button>
            <Nav onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="sticky top-0 z-40 flex min-h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur sm:gap-3 sm:px-4 lg:hidden">
          <Button variant="ghost" size="icon" aria-label="Abrir menu" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></Button>
          <Logo />
          <div className="ml-auto flex items-center gap-1"><Button size="icon" variant="ghost" aria-label="Sair" className="ml-auto" onClick={signOut}><LogOut className="h-5 w-5" /></Button></div>
        </header>
        <div className="hidden items-center justify-between border-b px-8 py-3 lg:flex"><Button title={collapsed ? "Expandir menu" : "Recolher menu"} aria-label={collapsed ? "Expandir menu" : "Recolher menu"} size="icon" variant="ghost" onClick={()=>setCollapsed(!collapsed)}><Menu/></Button><div className="flex items-center gap-3"><span className="text-xs text-muted-foreground">{mine?.name ?? "Administrador"}</span><Button size="sm" variant="ghost" onClick={signOut}><LogOut /> Sair</Button></div></div>
        {mine && <div className="flex justify-end px-3 py-1 sm:px-4 lg:px-8"><NotificationCenter shopId={mine.id} /></div>}
        {(trialWarning || billingExpired) && (
          <div className="mx-3 mt-3 flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 sm:mx-4 sm:flex-row sm:items-center sm:justify-between lg:mx-8">
            <div className="flex items-start gap-2 text-sm">
              <Crown className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">{billingExpired ? "Seu período de acesso terminou" : `Seu teste grátis termina em ${trialDaysRemaining} ${trialDaysRemaining === 1 ? "dia" : "dias"}`}</p>
                <p className="text-muted-foreground">{billingExpired ? "Escolha um plano para liberar novos agendamentos." : "Escolha seu plano para continuar usando todos os recursos sem interrupção."}</p>
              </div>
            </div>
            <Link to="/painel/assinatura" preload="intent" className="inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground">Ver assinatura</Link>
          </div>
        )}
        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-3 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-4 md:p-8">{isLoading ? null : error ? <div role="alert" className="panel p-6 text-destructive">Não foi possível identificar sua barbearia. Este sistema aceita uma barbearia por conta; solicite a correção de cadastros duplicados antes de continuar.</div> : mine ? <Outlet /> : <ShopOnboarding />}</main>
      </div>
    </div>
  );
}
