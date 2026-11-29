import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  CalendarCheck,
  Search,
  Scissors,
  ShieldCheck,
  Store,
} from "lucide-react";
import { verifyPlatformAdminAccess } from "@/lib/admin-middleware";
import { getPlatformAdminDashboard } from "@/lib/admin-dashboard.functions";

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: async () => {
    await verifyPlatformAdminAccess();
  },
  component: PlatformAdminDashboard,
});

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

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
    <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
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

function PlatformAdminDashboard() {
  const [search, setSearch] = useState("");
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: ["platform-admin-dashboard"],
    queryFn: () => getPlatformAdminDashboard(),
    staleTime: 30_000,
  });

  const filteredShops = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    if (!term) return data?.shops ?? [];
    return (data?.shops ?? []).filter((shop) =>
      [shop.name, shop.address ?? "", shop.phone ?? "", shop.slug]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(term),
    );
  }, [data?.shops, search]);

  return (
    <main className="min-h-dvh bg-background">
      <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <header className="flex flex-col gap-4 border-b border-border/70 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              Área exclusiva do proprietário
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              Administração
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Acompanhe a operação e as barbearias cadastradas no BarberCircuit.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground sm:self-auto">
            <span className="size-2 rounded-full bg-emerald-500" />
            Sessão administrativa protegida
          </div>
        </header>

        {error && (
          <section role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
            <p className="font-medium text-destructive">Não foi possível carregar o painel.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {error instanceof Error ? error.message : "Verifique a configuração do servidor e tente novamente."}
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

        {isPending ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
            Carregando indicadores da plataforma...
          </div>
        ) : data ? (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <MetricCard
                label="Barbearias cadastradas"
                value={data.totals.shops}
                detail="Total de estabelecimentos na plataforma"
                icon={Building2}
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

            <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
              <div className="flex flex-col gap-4 border-b border-border/70 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Store className="size-5 text-primary" aria-hidden="true" />
                    <h2 className="font-display text-xl font-semibold">Barbearias</h2>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Até 100 cadastros mais recentes.
                  </p>
                </div>
                <label className="relative block w-full sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Buscar barbearia..."
                    aria-label="Buscar barbearia"
                    className="h-10 w-full rounded-xl border border-input bg-background pl-9 pr-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </label>
              </div>

              {data.shops.length === 0 ? (
                <div className="p-10 text-center">
                  <Store className="mx-auto size-8 text-muted-foreground/60" aria-hidden="true" />
                  <p className="mt-3 font-medium">Nenhuma barbearia cadastrada</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Os novos estabelecimentos aparecerão aqui.
                  </p>
                </div>
              ) : filteredShops.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  Nenhuma barbearia encontrada para essa busca.
                </p>
              ) : (
                <>
                  <div className="divide-y divide-border/70 md:hidden">
                    {filteredShops.map((shop) => (
                      <article key={shop.id} className="space-y-2 p-4">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-medium">{shop.name}</h3>
                          <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground">
                            {dateFormatter.format(new Date(shop.created_at))}
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground">{shop.address || "Endereço não informado"}</p>
                        <p className="text-xs text-muted-foreground">{shop.phone || "Telefone não informado"}</p>
                      </article>
                    ))}
                  </div>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[620px] text-left text-sm">
                      <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-5 py-3 font-medium">Barbearia</th>
                          <th className="px-5 py-3 font-medium">Endereço</th>
                          <th className="px-5 py-3 font-medium">Telefone</th>
                          <th className="px-5 py-3 font-medium">Cadastro</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {filteredShops.map((shop) => (
                          <tr key={shop.id} className="transition-colors hover:bg-muted/30">
                            <td className="px-5 py-4 font-medium">{shop.name}</td>
                            <td className="px-5 py-4 text-muted-foreground">{shop.address || "—"}</td>
                            <td className="px-5 py-4 text-muted-foreground">{shop.phone || "—"}</td>
                            <td className="px-5 py-4 text-muted-foreground">
                              {dateFormatter.format(new Date(shop.created_at))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              <footer className="flex flex-col gap-2 border-t border-border/70 px-5 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                <span>{filteredShops.length} de {data.shops.length} barbearias exibidas</span>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  disabled={isFetching}
                  className="self-start font-medium text-primary hover:underline disabled:opacity-50 sm:self-auto"
                >
                  {isFetching ? "Atualizando..." : "Atualizar dados"}
                </button>
              </footer>
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
