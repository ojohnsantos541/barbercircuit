import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { History, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/barber/ui";
import { STATUS_LABEL } from "@/components/barber/AppointmentForms";
import { getRecentAppointmentHistory } from "@/lib/appointments.functions";
import { brl } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/painel/historico")({
  head: () => ({ meta: [{ title: "Histórico — BarberCircuit" }, { name: "description", content: "Histórico de alterações dos agendamentos." }] }),
  component: AppointmentHistoryPage,
});

const fields: [string, string][] = [
  ["customer_name", "Cliente"],
  ["service_name", "Serviço"],
  ["barber_name", "Barbeiro"],
  ["starts_at", "Início"],
  ["ends_at", "Término"],
  ["status", "Status"],
  ["price", "Valor"],
];

function formatValue(key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "price") return brl(Number(value));
  if (key === "status") return STATUS_LABEL[String(value)] ?? String(value);
  if (key === "starts_at" || key === "ends_at") return new Date(String(value)).toLocaleString("pt-BR");
  return String(value);
}

function AppointmentHistoryPage() {
  const getHistory = useServerFn(getRecentAppointmentHistory);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["owner-appointment-history"],
    queryFn: () => getHistory(),
  });

  const labels: Record<string, string> = {
    created: "Agendamento criado",
    updated: "Agendamento editado",
    cancelled: "Agendamento cancelado",
    deleted: "Agendamento excluído",
  };

  return (
    <>
      <PageHeader title="Histórico de agendamentos" subtitle="Registro das criações, alterações, cancelamentos e exclusões." />
      <div className="panel space-y-4 p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <History className="h-4 w-4" />
          Exibindo os últimos 100 eventos registrados.
        </div>
        {isLoading && <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando histórico...</div>}
        {isError && <p role="alert" className="py-6 text-sm text-destructive">Não foi possível carregar o histórico.</p>}
        {data?.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nenhum evento registrado ainda. Os registros começam após a ativação deste recurso.</p>}
        <div className="space-y-4">
          {data?.map((event: any) => {
            const oldValues = event.old_values ?? {};
            const newValues = event.new_values ?? {};
            const changed = fields.filter(([key]) => oldValues[key] !== newValues[key] && (oldValues[key] !== undefined || newValues[key] !== undefined));
            return (
              <article key={event.id} className="space-y-2 border-l-2 pl-3 sm:pl-4">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <h2 className="text-sm font-semibold">{labels[event.event_type] ?? "Alteração no agendamento"}</h2>
                  <time className="text-xs text-muted-foreground">{new Date(event.occurred_at).toLocaleString("pt-BR")}</time>
                </div>
                <p className="text-xs text-muted-foreground">Responsável: {event.actor_name}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {changed.map(([key, label]) => (
                    <div key={key} className="rounded-md bg-secondary/60 px-3 py-2 text-xs">
                      <p className="mb-1 font-medium text-muted-foreground">{label}</p>
                      {event.event_type === "created"
                        ? <p>{formatValue(key, newValues[key])}</p>
                        : event.event_type === "deleted"
                          ? <p>{formatValue(key, oldValues[key])}</p>
                          : <p className="break-words">{formatValue(key, oldValues[key])} <span className="text-muted-foreground">→</span> {formatValue(key, newValues[key])}</p>}
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </>
  );
}
