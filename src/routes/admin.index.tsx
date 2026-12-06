import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock3,
  CreditCard,
  Headset,
  LayoutDashboard,
  MapPin,
  Menu,
  Phone,
  Search,
  Scissors,
  ShieldCheck,
  Store,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { Logo } from "@/components/barber/ui";
import { AdminBillingPanel } from "@/components/admin/AdminBillingPanel";
import {
  getPlatformAdminDashboard,
  getPlatformAdminShopDetails,
  setPlatformAdminShopStatus,
} from "@/lib/admin-dashboard.functions";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "Administração da plataforma — BarberCircuit" },
      {
        name: "description",
        content: "Gestão das barbearias cadastradas na plataforma BarberCircuit.",
      },
      { property: "og:title", content: "Administração da plataforma — BarberCircuit" },
      {
        property: "og:description",
        content: "Gestão das barbearias cadastradas na plataforma BarberCircuit.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  ssr: false,
  component: PlatformAdminDashboard,
});

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

function StatusPill({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
        active
          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          : "bg-destructive/10 text-destructive"
      }`}
    >
      <span className={`size-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-destructive"}`} />
      {active ? "Ativa" : "Desativada"}
    </span>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: number;
  detail: string;
  icon: typeof Store;
}) {
  return (
    <section className="panel p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{label}</p>
        <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-4 font-display text-3xl font-semibold tracking-tight">
        {value.toLocaleString("pt-BR")}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </section>
  );
}

const adminNavigation = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "shops", label: "Barbearias", icon: Store },
  { id: "monitoring", label: "Monitoramento", icon: Activity },
  { id: "growth", label: "Crescimento", icon: TrendingUp },
  { id: "billing", label: "Assinaturas", icon: CreditCard },
  { id: "attention", label: "Atenção", icon: AlertCircle },
] as const;

type AdminSection = (typeof adminNavigation)[number]["id"];

function PlatformAdminDashboard() {
  const [activeSection, setActiveSection] = useState<AdminSection>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timeoutId);
  }, [search]);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest" | "name_asc">("newest");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [confirmStatus, setConfirmStatus] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const queryClient = useQueryClient();

  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: [
      "platform-admin-dashboard",
      page,
      pageSize,
      statusFilter,
      debouncedSearch,
      sortOrder,
    ],
    queryFn: () =>
      getPlatformAdminDashboard({
        data: { page, pageSize, status: statusFilter, search: debouncedSearch, sort: sortOrder },
      }),
    staleTime: 30_000,
    placeholderData: (previousData) => previousData,
  });

  const detailsQuery = useQuery({
    queryKey: ["platform-admin-shop-details", selectedShopId],
    queryFn: () => getPlatformAdminShopDetails({ data: { shopId: selectedShopId! } }),
    enabled: Boolean(selectedShopId),
  });

  const statusMutation = useMutation({
    mutationFn: (input: { shopId: string; isActive: boolean; reason?: string }) =>
      setPlatformAdminShopStatus({ data: input }),
    onSuccess: async (result) => {
      setConfirmStatus(null);
      setReason("");
      setStatusMessage(
        result.changed
          ? result.is_active
            ? "Barbearia reativada com sucesso."
            : "Barbearia desativada com sucesso. Os dados foram preservados."
          : "A barbearia já estava nesse status.",
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["platform-admin-dashboard"] }),
        queryClient.invalidateQueries({
          queryKey: ["platform-admin-shop-details", selectedShopId],
        }),
      ]);
    },
  });

  const filteredShops = useMemo(() => data?.shops ?? [], [data?.shops]);

  const openDetails = (shopId: string) => {
    setSelectedShopId(shopId);
    setConfirmStatus(null);
    setReason("");
    setStatusMessage("");
    statusMutation.reset();
  };

  const closeDetails = () => {
    if (statusMutation.isPending) return;
    setSelectedShopId(null);
    setConfirmStatus(null);
    setReason("");
    setStatusMessage("");
  };

  const confirmStatusChange = () => {
    if (!selectedShopId || confirmStatus === null) return;
    statusMutation.mutate({
      shopId: selectedShopId,
      isActive: confirmStatus,
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    });
  };

  const sectionTitles: Record<AdminSection, string> = {
    dashboard: "Dashboard",
    shops: "Barbearias",
    monitoring: "Monitoramento individual",
    growth: "Crescimento",
    billing: "Planos e assinaturas",
    attention: "Atenção",
  };
  const sectionDescriptions: Record<AdminSection, string> = {
    dashboard: "Visão geral da operação e dos principais indicadores da plataforma.",
    shops: "Pesquise, filtre e gerencie os estabelecimentos cadastrados.",
    monitoring: "Acompanhe a atividade e consulte os detalhes de cada barbearia.",
    growth: "Acompanhe novos cadastros, ativação e evolução da plataforma.",
    billing: "Consulte os planos, pagamentos e conceda cortesia às barbearias.",
    attention: "Barbearias ativas sem agendamentos criados nos últimos 30 dias.",
  };

  const renderNavigation = (onNavigate?: () => void) => (
    <nav aria-label="Navegação administrativa" className="flex-1 space-y-1 px-3">
      {adminNavigation.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setActiveSection(item.id);
              onNavigate?.();
            }}
            aria-current={isActive ? "page" : undefined}
            className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
              isActive
                ? "bg-sidebar-accent font-semibold text-sidebar-primary"
                : "text-sidebar-foreground hover:bg-sidebar-accent/60"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
            {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-background md:flex">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-0 py-0 md:flex">
        <div className="px-5 py-6">
          <Logo />
        </div>
        <div className="mx-4 mb-4 rounded-lg border border-sidebar-border bg-sidebar-accent p-3">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Plataforma
          </div>
          <div className="font-display text-lg font-semibold text-sidebar-accent-foreground">
            Administração
          </div>
        </div>
        {renderNavigation()}
        <a
          href="/admin/suporte"
          className="mx-3 mb-3 flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60"
        >
          <Headset className="size-4 shrink-0" aria-hidden="true" />
          <span>Central de suporte</span>
        </a>
        <a href="/admin/auditoria" className="mx-3 mb-3 flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60">
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          <span>Auditoria e exclusões</span>
        </a>
        <div className="mx-4 mb-5 mt-auto rounded-lg border border-sidebar-border bg-sidebar-accent p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-sidebar-accent-foreground">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            Acesso protegido
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Área exclusiva do administrador.</p>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Fechar menu"
            className="absolute inset-0 bg-background/80 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Menu administrativo"
            className="absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] shadow-xl"
          >
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
              className="absolute right-3 top-6 z-10 grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent"
            >
              <X className="size-5" />
            </button>
            <div className="px-5 py-6">
              <Logo />
            </div>
            <div className="mx-4 mb-4 rounded-lg border border-sidebar-border bg-sidebar-accent p-3">
              <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
                Plataforma
              </div>
              <div className="font-display text-lg font-semibold text-sidebar-accent-foreground">
                Administração
              </div>
            </div>
            {renderNavigation(() => setMobileMenuOpen(false))}
            <a
              href="/admin/suporte"
              onClick={() => setMobileMenuOpen(false)}
              className="mx-3 mb-3 flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60"
            >
              <Headset className="size-4 shrink-0" aria-hidden="true" />
              <span>Central de suporte</span>
            </a>
            <a href="/admin/auditoria" onClick={() => setMobileMenuOpen(false)} className="mx-3 mb-3 flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60">
              <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
              <span>Auditoria e exclusões</span>
            </a>
            <div className="mx-4 mb-5 mt-auto rounded-lg border border-sidebar-border bg-sidebar-accent p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-sidebar-accent-foreground">
                <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
                Acesso protegido
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Área exclusiva do administrador.</p>
            </div>
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex min-h-14 items-center gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur md:hidden">
          <button
            type="button"
            aria-label="Abrir menu administrativo"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(true)}
            className="grid size-10 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted"
          >
            <Menu className="size-5" />
          </button>
          <Logo />
          <span className="ml-auto text-xs text-muted-foreground">Admin</span>
        </header>
        <main className="min-h-dvh bg-background">
          <div className="mx-auto w-full max-w-4xl space-y-6 px-5 py-8">
            <header className="flex flex-col gap-4 border-b border-border/70 pb-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  Área exclusiva do administrador
                </div>
                <h1 className="mt-2 text-3xl font-semibold">{sectionTitles[activeSection]}</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  {sectionDescriptions[activeSection]}
                </p>
              </div>
              <div className="flex items-center gap-2 self-start rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground sm:self-auto">
                <span className="size-2 rounded-full bg-emerald-500" />
                Sessão administrativa protegida
              </div>
            </header>

            {error && (
              <section
                role="alert"
                className="rounded-xl border border-destructive/30 bg-destructive/5 p-4"
              >
                <p className="font-medium text-destructive">Não foi possível carregar o painel.</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {error instanceof Error
                    ? error.message
                    : "Verifique a configuração do servidor e tente novamente."}
                </p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="mt-3 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted"
                >
                  Tentar novamente
                </button>
              </section>
            )}

            {activeSection === "billing" ? (
              <AdminBillingPanel />
            ) : isPending ? (
              <div className="panel p-8 text-center text-sm text-muted-foreground">
                Carregando indicadores da plataforma...
              </div>
            ) : data ? (
              <>
                {activeSection === "dashboard" && (
                  <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                    <MetricCard
                      label="Barbearias cadastradas"
                      value={data.totals.shops}
                      detail="Total de estabelecimentos"
                      icon={Building2}
                    />
                    <MetricCard
                      label="Barbearias ativas"
                      value={data.totals.activeShops}
                      detail="Operando normalmente"
                      icon={CheckCircle2}
                    />
                    <MetricCard
                      label="Barbearias desativadas"
                      value={data.totals.inactiveShops}
                      detail="Acesso temporariamente bloqueado"
                      icon={Store}
                    />
                    <MetricCard
                      label="Barbeiros cadastrados"
                      value={data.totals.barbers}
                      detail="Profissionais registrados"
                      icon={Scissors}
                    />
                    <MetricCard
                      label="Agendamentos registrados"
                      value={data.totals.appointments}
                      detail="Total histórico da plataforma"
                      icon={CalendarCheck}
                    />
                  </section>
                )}

                {(activeSection === "dashboard" || activeSection === "growth") && (
                  <section className="grid gap-4 md:grid-cols-3">
                    <MetricCard
                      label="Retenção operacional (30 dias)"
                      value={data.engagement.retentionRate}
                      detail={`${data.engagement.activeShopsWithRecentActivity} de ${data.totals.activeShops} barbearias ativas tiveram agendamentos`}
                      icon={Activity}
                    />
                    <MetricCard
                      label="Novas barbearias (30 dias)"
                      value={data.engagement.newShopsLast30Days}
                      detail={`${data.engagement.newShopActivationRate}% de ativação entre os novos cadastros ativos`}
                      icon={Building2}
                    />
                    <MetricCard
                      label="Precisam de atenção"
                      value={data.engagement.shopsNeedingAttention}
                      detail="Barbearias ativas sem agendamentos nos últimos 30 dias"
                      icon={AlertTriangle}
                    />
                  </section>
                )}

                {(activeSection === "attention" || activeSection === "dashboard") && (
                  <section className="panel p-5">
                    <div className="mb-4">
                      <h2 className="font-display text-lg font-semibold">
                        Barbearias que precisam de atenção
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Estabelecimentos ativos sem agendamentos criados nos últimos 30 dias.
                      </p>
                    </div>
                    {data.engagement.attentionShops.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                        Todas as barbearias ativas tiveram movimentação nos últimos 30 dias.
                      </p>
                    ) : (
                      <div className="divide-y divide-border">
                        {data.engagement.attentionShops.map((shop) => (
                          <div
                            key={shop.id}
                            className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div>
                              <p className="font-medium">{shop.name}</p>
                              <p className="text-xs text-muted-foreground">
                                Cadastro em {dateFormatter.format(new Date(shop.createdAt))}
                              </p>
                            </div>
                            <span className="inline-flex w-fit items-center rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                              Sem atividade recente
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {data.engagement.shopsNeedingAttention >
                    data.engagement.attentionShops.length ? (
                      <p className="mt-3 text-xs text-muted-foreground">
                        Exibindo {data.engagement.attentionShops.length} de{" "}
                        {data.engagement.shopsNeedingAttention} barbearias.
                      </p>
                    ) : null}
                    <p className="mt-3 text-xs text-muted-foreground">
                      A atividade é calculada pela criação de agendamentos. Ausência de movimentação
                      não significa cancelamento da assinatura.
                    </p>
                  </section>
                )}

                {(activeSection === "growth" || activeSection === "dashboard") && (
                  <section className="grid gap-4 lg:grid-cols-2">
                    <article className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
                      <div className="mb-5">
                        <h2 className="font-display text-lg font-semibold">
                          Crescimento de barbearias
                        </h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Novos estabelecimentos cadastrados nos últimos seis meses.
                        </p>
                      </div>
                      <div
                        className="h-[260px] w-full"
                        role="img"
                        aria-label="Gráfico de novas barbearias cadastradas por mês"
                      >
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={data.monthlyTrends}
                            margin={{ top: 8, right: 8, left: -20, bottom: 4 }}
                          >
                            <CartesianGrid
                              stroke="var(--border)"
                              strokeDasharray="3 3"
                              vertical={false}
                            />
                            <XAxis
                              dataKey="month"
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                            />
                            <YAxis
                              allowDecimals={false}
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                            />
                            <Tooltip
                              cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                              contentStyle={{
                                borderRadius: 12,
                                border: "1px solid var(--border)",
                                background: "var(--card)",
                                color: "var(--foreground)",
                              }}
                              formatter={(value) => [
                                Number(value).toLocaleString("pt-BR"),
                                "Barbearias",
                              ]}
                            />
                            <Bar
                              dataKey="shops"
                              name="Barbearias"
                              fill="currentColor"
                              className="text-primary"
                              radius={[6, 6, 0, 0]}
                              maxBarSize={42}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </article>

                    <article className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
                      <div className="mb-5">
                        <h2 className="font-display text-lg font-semibold">
                          Volume de agendamentos
                        </h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Agendamentos registrados na plataforma por mês.
                        </p>
                      </div>
                      <div
                        className="h-[260px] w-full"
                        role="img"
                        aria-label="Gráfico de agendamentos registrados por mês"
                      >
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={data.monthlyTrends}
                            margin={{ top: 8, right: 8, left: -20, bottom: 4 }}
                          >
                            <CartesianGrid
                              stroke="var(--border)"
                              strokeDasharray="3 3"
                              vertical={false}
                            />
                            <XAxis
                              dataKey="month"
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                            />
                            <YAxis
                              allowDecimals={false}
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                            />
                            <Tooltip
                              cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                              contentStyle={{
                                borderRadius: 12,
                                border: "1px solid var(--border)",
                                background: "var(--card)",
                                color: "var(--foreground)",
                              }}
                              formatter={(value) => [
                                Number(value).toLocaleString("pt-BR"),
                                "Agendamentos",
                              ]}
                            />
                            <Bar
                              dataKey="appointments"
                              name="Agendamentos"
                              fill="currentColor"
                              className="text-primary"
                              radius={[6, 6, 0, 0]}
                              maxBarSize={42}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </article>
                  </section>
                )}

                {(activeSection === "shops" || activeSection === "monitoring") && (
                  <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
                    <div className="flex flex-col gap-4 border-b border-border/70 p-5 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <Store className="size-5 text-primary" aria-hidden="true" />
                          <h2 className="font-display text-xl font-semibold">
                            {activeSection === "monitoring"
                              ? "Monitoramento individual"
                              : "Barbearias"}
                          </h2>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {activeSection === "monitoring"
                            ? "Abra os detalhes de uma barbearia para acompanhar agendamentos, histórico e atividade."
                            : "Pesquise, filtre e organize todos os estabelecimentos cadastrados."}
                        </p>
                      </div>
                      <div className="grid w-full gap-2 sm:w-auto sm:min-w-[560px] sm:grid-cols-[minmax(180px,1fr)_150px_170px]">
                        <label className="relative block">
                          <Search
                            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <input
                            value={search}
                            onChange={(event) => {
                              setSearch(event.target.value);
                              setPage(1);
                            }}
                            placeholder="Nome, proprietário, telefone..."
                            aria-label="Buscar barbearia ou proprietário"
                            className="h-10 w-full rounded-xl border border-input bg-background pl-9 pr-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
                          />
                        </label>
                        <label className="sr-only" htmlFor="shop-status-filter">
                          Filtrar por status
                        </label>
                        <select
                          id="shop-status-filter"
                          value={statusFilter}
                          onChange={(event) => {
                            setStatusFilter(event.target.value as typeof statusFilter);
                            setPage(1);
                          }}
                          className="h-10 rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <option value="all">Todos os status</option>
                          <option value="active">Ativas</option>
                          <option value="inactive">Desativadas</option>
                        </select>
                        <label className="sr-only" htmlFor="shop-sort-order">
                          Ordenar barbearias
                        </label>
                        <select
                          id="shop-sort-order"
                          value={sortOrder}
                          onChange={(event) => {
                            setSortOrder(event.target.value as typeof sortOrder);
                            setPage(1);
                          }}
                          className="h-10 rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <option value="newest">Mais recentes</option>
                          <option value="oldest">Mais antigas</option>
                          <option value="name_asc">Nome (A–Z)</option>
                        </select>
                      </div>
                    </div>

                    {data.shops.length === 0 ? (
                      <div className="p-10 text-center">
                        <Store
                          className="mx-auto size-8 text-muted-foreground/60"
                          aria-hidden="true"
                        />
                        <p className="mt-3 font-medium">Nenhuma barbearia cadastrada</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Os novos estabelecimentos aparecerão aqui.
                        </p>
                      </div>
                    ) : filteredShops.length === 0 ? (
                      <p className="p-8 text-center text-sm text-muted-foreground">
                        Nenhuma barbearia encontrada com esses filtros.
                      </p>
                    ) : (
                      <>
                        <div className="divide-y divide-border/70 md:hidden">
                          {filteredShops.map((shop) => (
                            <article key={shop.id} className="space-y-3 p-4">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <h3 className="font-medium">{shop.name}</h3>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Proprietário: {shop.owner_name}
                                  </p>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Cadastro em {dateFormatter.format(new Date(shop.created_at))}
                                  </p>
                                </div>
                                <StatusPill active={shop.is_active} />
                              </div>
                              <p className="text-sm text-muted-foreground">
                                {shop.address || "Endereço não informado"}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {shop.phone || "Telefone não informado"}
                              </p>
                              <button
                                type="button"
                                onClick={() => openDetails(shop.id)}
                                className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-input text-sm font-medium transition-colors hover:bg-accent"
                              >
                                Ver detalhes e gerenciar
                              </button>
                            </article>
                          ))}
                        </div>
                        <div className="hidden overflow-x-auto md:block">
                          <table className="w-full min-w-[760px] text-left text-sm">
                            <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                              <tr>
                                <th className="px-5 py-3 font-medium">Barbearia</th>
                                <th className="px-5 py-3 font-medium">Endereço</th>
                                <th className="px-5 py-3 font-medium">Telefone</th>
                                <th className="px-5 py-3 font-medium">Cadastro</th>
                                <th className="px-5 py-3 font-medium">Status</th>
                                <th className="px-5 py-3 text-right font-medium">Ações</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/70">
                              {filteredShops.map((shop) => (
                                <tr key={shop.id} className="transition-colors hover:bg-muted/30">
                                  <td className="px-5 py-4">
                                    <p className="font-medium">{shop.name}</p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                      Proprietário: {shop.owner_name}
                                    </p>
                                  </td>
                                  <td className="px-5 py-4 text-muted-foreground">
                                    {shop.address || "—"}
                                  </td>
                                  <td className="px-5 py-4 text-muted-foreground">
                                    {shop.phone || "—"}
                                  </td>
                                  <td className="px-5 py-4 text-muted-foreground">
                                    {dateFormatter.format(new Date(shop.created_at))}
                                  </td>
                                  <td className="px-5 py-4">
                                    <StatusPill active={shop.is_active} />
                                  </td>
                                  <td className="px-5 py-4 text-right">
                                    <button
                                      type="button"
                                      onClick={() => openDetails(shop.id)}
                                      className="rounded-lg border border-input px-3 py-2 text-xs font-medium transition-colors hover:bg-accent"
                                    >
                                      Ver detalhes
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                    <footer className="flex flex-col gap-3 border-t border-border/70 px-5 py-4 text-xs text-muted-foreground">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <span>
                          {data.pagination.total === 0
                            ? "Nenhuma barbearia encontrada"
                            : `Exibindo ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, data.pagination.total)} de ${data.pagination.total} barbearias`}
                        </span>
                        <button
                          type="button"
                          onClick={() => void refetch()}
                          disabled={isFetching}
                          className="self-start font-medium text-primary hover:underline disabled:opacity-50 sm:self-auto"
                        >
                          {isFetching ? "Atualizando..." : "Atualizar dados"}
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span>
                          Página {data.pagination.page} de {data.pagination.totalPages}
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setPage((current) => Math.max(1, current - 1))}
                            disabled={page <= 1 || isFetching}
                            className="h-9 rounded-lg border border-input px-3 font-medium text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Anterior
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPage((current) =>
                                Math.min(data.pagination.totalPages, current + 1),
                              )
                            }
                            disabled={page >= data.pagination.totalPages || isFetching}
                            className="h-9 rounded-lg border border-input px-3 font-medium text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Próxima
                          </button>
                        </div>
                      </div>
                    </footer>
                  </section>
                )}
              </>
            ) : null}
          </div>

          {selectedShopId && (
            <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-3 sm:p-6">
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="shop-details-title"
                className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-background shadow-2xl"
              >
                <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border bg-background/95 p-5 backdrop-blur">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-primary">
                      Gestão do estabelecimento
                    </p>
                    <h2
                      id="shop-details-title"
                      className="mt-1 font-display text-2xl font-semibold"
                    >
                      {detailsQuery.data?.shop.name ?? "Detalhes da barbearia"}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={closeDetails}
                    disabled={statusMutation.isPending}
                    aria-label="Fechar detalhes"
                    className="grid size-10 shrink-0 place-items-center rounded-xl border border-input hover:bg-accent disabled:opacity-50"
                  >
                    <X className="size-4" />
                  </button>
                </header>

                <div className="space-y-6 p-5 sm:p-6">
                  {detailsQuery.isPending ? (
                    <div className="py-12 text-center text-sm text-muted-foreground">
                      Carregando detalhes...
                    </div>
                  ) : detailsQuery.error ? (
                    <div
                      role="alert"
                      className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
                    >
                      {detailsQuery.error instanceof Error
                        ? detailsQuery.error.message
                        : "Não foi possível carregar os detalhes."}
                      <button
                        type="button"
                        onClick={() => void detailsQuery.refetch()}
                        className="ml-2 underline"
                      >
                        Tentar novamente
                      </button>
                    </div>
                  ) : detailsQuery.data ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                        <div>
                          <p className="text-xs text-muted-foreground">Status atual</p>
                          <div className="mt-2">
                            <StatusPill active={detailsQuery.data.shop.is_active} />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmStatus(!detailsQuery.data!.shop.is_active);
                            setReason("");
                            setStatusMessage("");
                            statusMutation.reset();
                          }}
                          className={`inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-semibold transition-colors ${
                            detailsQuery.data.shop.is_active
                              ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              : "bg-primary text-primary-foreground hover:bg-primary/90"
                          }`}
                        >
                          {detailsQuery.data.shop.is_active
                            ? "Desativar barbearia"
                            : "Reativar barbearia"}
                        </button>
                      </div>

                      {confirmStatus !== null && (
                        <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                          <div>
                            <h3 className="font-semibold">
                              {confirmStatus ? "Confirmar reativação" : "Confirmar desativação"}
                            </h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {confirmStatus
                                ? "A barbearia voltará a acessar o painel e receber novos agendamentos."
                                : "O proprietário e os barbeiros perderão acesso, a página pública ficará indisponível e novos agendamentos serão bloqueados. Os dados e históricos serão preservados."}
                            </p>
                          </div>
                          <label className="block space-y-1.5 text-sm">
                            Motivo (opcional)
                            <textarea
                              value={reason}
                              onChange={(event) => setReason(event.target.value)}
                              maxLength={300}
                              rows={2}
                              placeholder="Registre o motivo para o histórico administrativo..."
                              className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                            <span className="block text-right text-xs text-muted-foreground">
                              {reason.length}/300
                            </span>
                          </label>
                          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <button
                              type="button"
                              onClick={() => setConfirmStatus(null)}
                              disabled={statusMutation.isPending}
                              className="h-10 rounded-xl border border-input px-4 text-sm font-medium hover:bg-accent disabled:opacity-50"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={confirmStatusChange}
                              disabled={statusMutation.isPending}
                              className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                            >
                              {statusMutation.isPending ? "Salvando..." : "Confirmar alteração"}
                            </button>
                          </div>
                          {statusMutation.error && (
                            <p role="alert" className="text-sm text-destructive">
                              {statusMutation.error instanceof Error
                                ? statusMutation.error.message
                                : "Não foi possível alterar o status."}
                            </p>
                          )}
                        </div>
                      )}

                      {statusMessage && (
                        <p
                          role="status"
                          className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-700 dark:text-emerald-400"
                        >
                          {statusMessage}
                        </p>
                      )}

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-border p-4">
                          <p className="text-xs text-muted-foreground">Proprietário</p>
                          <p className="mt-1 font-medium">{detailsQuery.data.owner.name}</p>
                          <p className="mt-1 break-all text-sm text-muted-foreground">
                            {detailsQuery.data.owner.email}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border p-4">
                          <p className="text-xs text-muted-foreground">Link público</p>
                          <a
                            href={`/b/${detailsQuery.data.shop.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-block break-all text-sm font-medium text-primary underline underline-offset-4"
                          >
                            /b/{detailsQuery.data.shop.slug}
                          </a>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Identificador: {detailsQuery.data.shop.id}
                          </p>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="flex items-start gap-3 rounded-xl border border-border p-4">
                          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div>
                            <p className="text-xs text-muted-foreground">Endereço</p>
                            <p className="mt-1 text-sm">
                              {detailsQuery.data.shop.address || "Não informado"}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-3 rounded-xl border border-border p-4">
                          <Phone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div>
                            <p className="text-xs text-muted-foreground">Telefone</p>
                            <p className="mt-1 text-sm">
                              {detailsQuery.data.shop.phone || "Não informado"}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-3 rounded-xl border border-border p-4">
                          <Clock3 className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div>
                            <p className="text-xs text-muted-foreground">Cadastro</p>
                            <p className="mt-1 text-sm">
                              {dateTimeFormatter.format(
                                new Date(detailsQuery.data.shop.created_at),
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-3 rounded-xl border border-border p-4">
                          <Clock3 className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div>
                            <p className="text-xs text-muted-foreground">Última atualização</p>
                            <p className="mt-1 text-sm">
                              {dateTimeFormatter.format(
                                new Date(detailsQuery.data.shop.updated_at),
                              )}
                            </p>
                          </div>
                        </div>
                      </div>

                      <section>
                        <h3 className="mb-3 font-semibold">Resumo da operação</h3>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {[
                            {
                              label: "Barbeiros",
                              value: detailsQuery.data.totals.barbers,
                              icon: Scissors,
                            },
                            {
                              label: "Serviços",
                              value: detailsQuery.data.totals.services,
                              icon: Store,
                            },
                            {
                              label: "Clientes",
                              value: detailsQuery.data.totals.customers,
                              icon: Users,
                            },
                            {
                              label: "Agendamentos",
                              value: detailsQuery.data.totals.appointments,
                              icon: CalendarCheck,
                            },
                          ].map((item) => (
                            <div key={item.label} className="rounded-xl border border-border p-3">
                              <item.icon className="size-4 text-primary" aria-hidden="true" />
                              <p className="mt-2 text-2xl font-semibold tabular-nums">
                                {item.value.toLocaleString("pt-BR")}
                              </p>
                              <p className="text-xs text-muted-foreground">{item.label}</p>
                            </div>
                          ))}
                        </div>
                      </section>

                      <section>
                        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                          <div>
                            <h3 className="font-semibold">Atividade da barbearia</h3>
                            <p className="text-sm text-muted-foreground">
                              Agendamentos criados nos últimos seis meses para análise de atividade.
                            </p>
                          </div>
                          <span
                            className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-medium ${
                              detailsQuery.data.activity.appointmentsLast30Days > 0
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                : "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                            }`}
                          >
                            {detailsQuery.data.activity.appointmentsLast30Days > 0
                              ? "Com atividade nos últimos 30 dias"
                              : "Sem atividade nos últimos 30 dias"}
                          </span>
                        </div>
                        <div className="mb-4 grid gap-3 sm:grid-cols-2">
                          <div className="rounded-xl border border-border p-4">
                            <p className="text-xs text-muted-foreground">
                              Agendamentos nos últimos 30 dias
                            </p>
                            <p className="mt-1 text-2xl font-semibold tabular-nums">
                              {detailsQuery.data.activity.appointmentsLast30Days.toLocaleString(
                                "pt-BR",
                              )}
                            </p>
                          </div>
                          <div className="rounded-xl border border-border p-4">
                            <p className="text-xs text-muted-foreground">
                              Último agendamento criado
                            </p>
                            <p className="mt-1 text-sm font-semibold">
                              {detailsQuery.data.activity.lastAppointmentCreatedAt
                                ? dateTimeFormatter.format(
                                    new Date(detailsQuery.data.activity.lastAppointmentCreatedAt),
                                  )
                                : "Nenhum agendamento registrado"}
                            </p>
                          </div>
                        </div>
                        <div className="h-[220px] w-full rounded-xl border border-border p-3">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={detailsQuery.data.activity.monthlyAppointments}
                              margin={{ top: 8, right: 8, left: -20, bottom: 4 }}
                            >
                              <CartesianGrid
                                stroke="var(--border)"
                                strokeDasharray="3 3"
                                vertical={false}
                              />
                              <XAxis
                                dataKey="month"
                                tickLine={false}
                                axisLine={false}
                                tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                              />
                              <YAxis
                                allowDecimals={false}
                                tickLine={false}
                                axisLine={false}
                                tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                              />
                              <Tooltip
                                cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                                contentStyle={{
                                  borderRadius: 12,
                                  border: "1px solid var(--border)",
                                  background: "var(--card)",
                                  color: "var(--foreground)",
                                }}
                                formatter={(value) => [
                                  Number(value).toLocaleString("pt-BR"),
                                  "Agendamentos",
                                ]}
                              />
                              <Bar
                                dataKey="appointments"
                                name="Agendamentos"
                                fill="currentColor"
                                className="text-primary"
                                radius={[6, 6, 0, 0]}
                                maxBarSize={42}
                              />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                          A atividade considera a data de criação dos registros, não a data marcada
                          para o atendimento.
                        </p>
                      </section>

                      <section>
                        <h3 className="mb-3 font-semibold">Histórico de status</h3>
                        {detailsQuery.data.statusHistory.length === 0 ? (
                          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                            Nenhuma alteração de status registrada.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {detailsQuery.data.statusHistory.map((entry) => (
                              <article
                                key={entry.id}
                                className="flex flex-col gap-1 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div>
                                  <p className="text-sm font-medium">
                                    {entry.new_is_active
                                      ? "Barbearia reativada"
                                      : "Barbearia desativada"}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {entry.reason || "Sem motivo informado"}
                                  </p>
                                </div>
                                <time className="text-xs text-muted-foreground">
                                  {dateTimeFormatter.format(new Date(entry.created_at))}
                                </time>
                              </article>
                            ))}
                          </div>
                        )}
                      </section>
                    </>
                  ) : null}
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
