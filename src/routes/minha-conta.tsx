import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CalendarCheck2, CalendarDays, Clock3, History, LogOut, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Logo } from "@/components/barber/ui";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/minha-conta")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      throw redirect({ to: "/cliente/entrar", search: { redirect: "/minha-conta" } });
    }
    return { user: data.user };
  },
  head: () => ({ meta: [{ title: "Minha Conta — BarberCircuit" }, { name: "description", content: "Consulte seus agendamentos em todas as barbearias." }, { property: "og:title", content: "Minha Conta — BarberCircuit" }, { property: "og:description", content: "Consulte seus agendamentos em todas as barbearias." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: MyCustomerAccount,
});

function saoPauloDate(date = new Date(), timezone = "America/Sao_Paulo") {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values["year"]}-${values["month"]}-${values["day"]}`;
}

function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

function formatDate(value: string, timezone = "America/Sao_Paulo") {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: timezone,
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

function formatTime(value: string, timezone = "America/Sao_Paulo") {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function statusLabel(status: string) {
  if (status === "confirmado") return "Confirmado";
  if (status === "concluido") return "Concluído";
  if (status === "cancelado") return "Cancelado";
  if (status === "nao_compareceu") return "Não compareceu";
  if (status === "em_andamento") return "Em andamento";
  return status;
}

function MyCustomerAccount() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const [profileName, setProfileName] = useState(typeof user.user_metadata?.["full_name"] === "string" ? user.user_metadata["full_name"] : "");
  const [profileWhatsApp, setProfileWhatsApp] = useState(typeof user.user_metadata?.["whatsapp"] === "string" ? user.user_metadata["whatsapp"] : "");
  const [savedProfileName, setSavedProfileName] = useState(typeof user.user_metadata?.["full_name"] === "string" ? user.user_metadata["full_name"] : "");
  const [savedProfileWhatsApp, setSavedProfileWhatsApp] = useState(typeof user.user_metadata?.["whatsapp"] === "string" ? user.user_metadata["whatsapp"] : "");
  const [profileEmail, setProfileEmail] = useState(user.email ?? "");
  const [savedProfileEmail, setSavedProfileEmail] = useState(user.email ?? "");
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [appointmentToCancel, setAppointmentToCancel] = useState<{ appointment_id: string; starts_at: string; barbershop_name: string; timezone: string } | null>(null);
  const [appointmentToReschedule, setAppointmentToReschedule] = useState<{ appointment_id: string; starts_at: string; barbershop_name: string; timezone: string } | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(saoPauloDate());
  const [rescheduleTime, setRescheduleTime] = useState("");
  const today = saoPauloDate(new Date(), appointmentToReschedule?.timezone || "America/Sao_Paulo");
  const { data: appointments, isPending, error } = useQuery({
    queryKey: ["my-customer-appointments", user.id],
    queryFn: async () => {
      const { data, error: queryError } = await supabase.rpc("get_my_customer_appointments");
      if (queryError) throw queryError;
      return data ?? [];
    },
  });

  const rescheduleSlots = useQuery({
    queryKey: ["my-customer-reschedule-slots", appointmentToReschedule?.appointment_id, rescheduleDate],
    enabled: Boolean(appointmentToReschedule && rescheduleDate),
    queryFn: async () => {
      const { data, error: slotsError } = await supabase.rpc("get_my_customer_reschedule_slots", {
        _appointment_id: appointmentToReschedule!.appointment_id,
        _date: rescheduleDate,
      });
      if (slotsError) throw slotsError;
      return data ?? [];
    },
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  });

  const rescheduleAppointment = useMutation({
    mutationFn: async () => {
      if (!appointmentToReschedule || !rescheduleTime) throw new Error("Escolha uma nova data e horário.");
      const { error: rescheduleError } = await supabase.rpc("reschedule_my_customer_appointment", {
        _appointment_id: appointmentToReschedule.appointment_id,
        _date: rescheduleDate,
        _time: rescheduleTime,
      });
      if (rescheduleError) throw rescheduleError;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["my-customer-appointments", user.id] });
      setAppointmentToReschedule(null);
      setRescheduleTime("");
      toast.success("Agendamento remarcado com sucesso.");
    },
    onError: (rescheduleError: Error) => {
      toast.error(rescheduleError.message || "Não foi possível remarcar o agendamento.");
      void rescheduleSlots.refetch();
    },
  });

  const cancelAppointment = useMutation({
    mutationFn: async (appointmentId: string) => {
      const { error: cancelError } = await supabase.rpc("cancel_my_customer_appointment", {
        _appointment_id: appointmentId,
      });
      if (cancelError) throw cancelError;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["my-customer-appointments", user.id] });
      setAppointmentToCancel(null);
      toast.success("Agendamento cancelado com sucesso.");
    },
    onError: (cancelError: Error) => {
      toast.error(cancelError.message || "Não foi possível cancelar o agendamento.");
    },
  });

  function canCancelAppointment(appointment: NonNullable<typeof appointments>[number]) {
    return appointment.status === "confirmado"
      && new Date(appointment.starts_at).getTime() - Date.now() >= 60 * 60 * 1000;
  }

  async function saveProfile() {
    const digits = profileWhatsApp.replace(/\D/g, "");
    const normalizedWhatsApp = digits.length === 10 || digits.length === 11
      ? `+55${digits}`
      : (digits.length === 12 || digits.length === 13) && digits.startsWith("55")
        ? `+${digits}`
        : "";
    if (profileName.trim().length < 2) {
      toast.error("Informe seu nome completo.");
      return;
    }
    if (!normalizedWhatsApp) {
      toast.error("Informe um WhatsApp válido com DDD.");
      return;
    }
    const normalizedEmail = profileEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      toast.error("Informe um e-mail válido.");
      return;
    }
    const emailChanged = normalizedEmail !== (user.email ?? "").toLowerCase();
    setSavingProfile(true);
    try {
      const { error: metadataError } = await supabase.auth.updateUser({
        data: { full_name: profileName.trim(), whatsapp: normalizedWhatsApp },
      });
      if (metadataError) throw metadataError;

      setProfileName(profileName.trim());
      setProfileWhatsApp(normalizedWhatsApp);
      setSavedProfileName(profileName.trim());
      setSavedProfileWhatsApp(normalizedWhatsApp);

      if (emailChanged) {
        const { error: emailError } = await supabase.auth.updateUser(
          { email: normalizedEmail },
          { emailRedirectTo: `${window.location.origin}/minha-conta` },
        );
        if (emailError) throw emailError;
        toast.success("Solicitação enviada. Verifique as caixas de entrada do e-mail atual e do novo endereço para confirmar a alteração. Se não encontrar a mensagem, confira também o Spam ou Lixo eletrônico.");
      } else {
        setProfileEmail(normalizedEmail);
        setSavedProfileEmail(normalizedEmail);
        toast.success("Cadastro atualizado com sucesso.");
      }
      setEditingProfile(false);
    } catch (cause) {
      const authError = cause as { code?: string; message?: string };
      if (authError.code === "email_address_invalid") {
        toast.error("O Supabase recusou o endereço de e-mail. Confira o endereço digitado e tente novamente.");
      } else if (authError.code === "email_exists") {
        toast.error("Este e-mail já está sendo usado por outra conta.");
      } else if (authError.code === "over_email_send_rate_limit") {
        toast.error("O limite de envio foi atingido. Aguarde alguns minutos antes de tentar novamente.");
      } else {
        toast.error(authError.message || "Não foi possível atualizar seu cadastro. Tente novamente.");
      }
    } finally {
      setSavingProfile(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.assign("/cliente/entrar");
  }

  const name = profileName.trim() || "Cliente";
  const now = Date.now();
  const upcomingAppointments = (appointments ?? [])
    .filter((appointment) => {
      const isClosed = ["concluido", "cancelado", "nao_compareceu"].includes(appointment.status);
      return !isClosed && new Date(appointment.starts_at).getTime() >= now;
    })
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  const appointmentHistory = (appointments ?? [])
    .filter((appointment) => {
      const isClosed = ["concluido", "cancelado", "nao_compareceu"].includes(appointment.status);
      return isClosed || new Date(appointment.starts_at).getTime() < now;
    })
    .sort((a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime());

  function renderAppointment(appointment: NonNullable<typeof appointments>[number]) {
    return (
      <article key={appointment.appointment_id} className="panel flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-semibold">{appointment.barbershop_name}</p>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground"><Scissors className="h-4 w-4" />{appointment.service_name ?? "Serviço"}</p>
          <p className="mt-1 text-sm text-muted-foreground">Profissional: {appointment.barber_name ?? "A definir"}</p>
          <p className="mt-2 flex items-center gap-2 text-sm"><Clock3 className="h-4 w-4 text-primary" />{formatDate(appointment.starts_at, appointment.timezone)} às {formatTime(appointment.starts_at, appointment.timezone)}</p>
        </div>
        <div className="flex w-full min-w-0 flex-col items-stretch gap-3 sm:w-auto sm:shrink-0 sm:items-end">
          <span className={appointment.status === "confirmado" ? "rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary" : "rounded-full bg-muted px-3 py-1 text-xs font-medium"}>{statusLabel(appointment.status)}</span>
          <span className="font-semibold">R$ {Number(appointment.price).toFixed(2).replace(".", ",")}</span>
          <Link to="/b/$slug" params={{ slug: appointment.barbershop_slug }} className="break-words text-left text-sm text-primary underline-offset-4 hover:underline sm:text-right">Agendar novamente</Link>
          {canCancelAppointment(appointment) ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => {
                setRescheduleDate(saoPauloDate(new Date(), appointment.timezone));
                setRescheduleTime("");
                setAppointmentToReschedule({
                  appointment_id: appointment.appointment_id,
                  starts_at: appointment.starts_at,
                  barbershop_name: appointment.barbershop_name,
                  timezone: appointment.timezone,
                });
              }}
            >
              Remarcar horário
            </Button>
          ) : null}
          {canCancelAppointment(appointment) ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => setAppointmentToCancel({
                appointment_id: appointment.appointment_id,
                starts_at: appointment.starts_at,
                barbershop_name: appointment.barbershop_name,
                timezone: appointment.timezone,
              })}
            >
              Cancelar agendamento
            </Button>
          ) : appointment.status === "confirmado" && new Date(appointment.starts_at).getTime() > Date.now() ? (
            <p className="text-xs text-muted-foreground">Prazo de cancelamento encerrado (menos de 1 hora).</p>
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <main className="min-h-dvh bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-5">
          <Logo />
          <Button variant="outline" size="sm" onClick={signOut}><LogOut className="mr-2 h-4 w-4" />Sair</Button>
        </div>
      </header>
      <div className="mx-auto max-w-4xl space-y-6 px-5 py-8">
        <section>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Área do cliente</p>
          <h1 className="mt-2 text-3xl font-semibold">Olá, {name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
          <p className="mt-3 max-w-2xl text-sm text-muted-foreground">Aqui você consulta seus agendamentos realizados nas barbearias que utilizam o BarberCircuit.</p>
        </section>

        <section className="panel p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2"><Scissors className="h-5 w-5 text-primary" /><h2 className="text-lg font-semibold">Meus dados</h2></div>
            {!editingProfile && <Button type="button" variant="outline" size="sm" onClick={() => setEditingProfile(true)}>Atualizar cadastro</Button>}
          </div>
          {editingProfile ? (
            <div className="space-y-3">
              <label className="block space-y-1.5 text-sm font-medium">
                Nome completo
                <Input value={profileName} onChange={(event) => setProfileName(event.target.value)} autoComplete="name" maxLength={100} />
              </label>
              <div className="space-y-1.5">
                <label htmlFor="customer-profile-email" className="text-sm font-medium">E-mail</label>
                <Input id="customer-profile-email" type="email" value={profileEmail} onChange={(event) => setProfileEmail(event.target.value)} autoComplete="email" required />
                <p className="text-xs text-muted-foreground">Para sua segurança, enviaremos um link de confirmação ao novo endereço. A alteração só será concluída após a confirmação.</p>
              </div>
              <label className="block space-y-1.5 text-sm font-medium">
                WhatsApp com DDD
                <Input type="tel" value={profileWhatsApp} onChange={(event) => setProfileWhatsApp(event.target.value)} autoComplete="tel" placeholder="(11) 99999-9999" />
              </label>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => {
                  setProfileName(savedProfileName);
                  setProfileWhatsApp(savedProfileWhatsApp);
                  setProfileEmail(savedProfileEmail);
                  setEditingProfile(false);
                }} disabled={savingProfile}>Cancelar</Button>
                <Button type="button" onClick={() => void saveProfile()} disabled={savingProfile}>{savingProfile ? "Salvando..." : "Salvar alterações"}</Button>
              </div>
            </div>
          ) : (
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-muted-foreground">Nome completo</dt><dd className="mt-1 break-words font-medium">{name}</dd></div>
              <div><dt className="text-muted-foreground">E-mail</dt><dd className="mt-1 break-all font-medium">{user.email}</dd></div>
              <div><dt className="text-muted-foreground">WhatsApp</dt><dd className="mt-1 break-words font-medium">{profileWhatsApp || "Não informado"}</dd></div>
            </dl>
          )}
        </section>

        {error && <div role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">Não foi possível carregar seus agendamentos. Atualize a página e tente novamente.</div>}
        {isPending ? (
          <div className="panel p-8 text-center text-sm text-muted-foreground">Carregando seus agendamentos...</div>
        ) : (
          <>
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2"><CalendarCheck2 className="h-5 w-5 text-primary" /><h2 className="text-xl font-semibold">Próximos agendamentos</h2></div>
                <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">{upcomingAppointments.length}</span>
              </div>
              {upcomingAppointments.length ? (
                <div className="space-y-3">{upcomingAppointments.map(renderAppointment)}</div>
              ) : (
                <div className="panel p-6 text-center">
                  <CalendarDays className="mx-auto h-9 w-9 text-muted-foreground" />
                  <h3 className="mt-3 font-semibold">Nenhum próximo agendamento</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Quando você fizer uma reserva, ela aparecerá nesta seção.</p>
                </div>
              )}
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2"><History className="h-5 w-5 text-primary" /><h2 className="text-xl font-semibold">Histórico</h2></div>
                <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">{appointmentHistory.length}</span>
              </div>
              {appointmentHistory.length ? (
                <div className="space-y-3">{appointmentHistory.map(renderAppointment)}</div>
              ) : (
                <div className="panel p-6 text-center">
                  <History className="mx-auto h-9 w-9 text-muted-foreground" />
                  <h3 className="mt-3 font-semibold">Seu histórico aparecerá aqui</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Os atendimentos anteriores e os agendamentos encerrados ficarão organizados nesta seção.</p>
                </div>
              )}
            </section>
          </>
        )}
        <AlertDialog
          open={Boolean(appointmentToCancel)}
          onOpenChange={(open) => {
            if (!open && !cancelAppointment.isPending) setAppointmentToCancel(null);
          }}
        >
          <AlertDialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto">
            <AlertDialogHeader>
              <AlertDialogTitle>Cancelar agendamento?</AlertDialogTitle>
              <AlertDialogDescription>
                Deseja realmente cancelar seu atendimento em {appointmentToCancel?.barbershop_name} no dia{" "}
                {appointmentToCancel ? formatDate(appointmentToCancel.starts_at, appointmentToCancel.timezone) : ""} às{" "}
                {appointmentToCancel ? formatTime(appointmentToCancel.starts_at, appointmentToCancel.timezone) : ""}?
                Essa ação libera o horário para outro cliente e não pode ser desfeita.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row">
              <AlertDialogCancel className="w-full sm:w-auto" disabled={cancelAppointment.isPending}>Voltar</AlertDialogCancel>
              <AlertDialogAction
                disabled={cancelAppointment.isPending || !appointmentToCancel}
                onClick={(event) => {
                  event.preventDefault();
                  if (appointmentToCancel) cancelAppointment.mutate(appointmentToCancel.appointment_id);
                }}
                className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/90 sm:w-auto"
              >
                {cancelAppointment.isPending ? "Cancelando..." : "Confirmar cancelamento"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <AlertDialog
          open={Boolean(appointmentToReschedule)}
          onOpenChange={(open) => {
            if (!open && !rescheduleAppointment.isPending) {
              setAppointmentToReschedule(null);
              setRescheduleTime("");
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remarcar agendamento</AlertDialogTitle>
              <AlertDialogDescription>
                Escolha uma nova data e horário para seu atendimento em {appointmentToReschedule?.barbershop_name}.
                O serviço e o profissional serão mantidos.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-4">
              <label className="block space-y-2 text-sm font-medium">
                Nova data
                <Input
                  type="date"
                  min={today}
                  max={addDays(today, 60)}
                  value={rescheduleDate}
                  onChange={(event) => {
                    setRescheduleDate(event.target.value);
                    setRescheduleTime("");
                  }}
                />
              </label>
              <div className="space-y-2">
                <p className="text-sm font-medium">Horários disponíveis</p>
                {rescheduleSlots.isFetching ? (
                  <p className="text-sm text-muted-foreground">Consultando a agenda...</p>
                ) : rescheduleSlots.error ? (
                  <p role="alert" className="text-sm text-destructive">Não foi possível consultar os horários. Tente novamente.</p>
                ) : rescheduleSlots.data?.length ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {rescheduleSlots.data.map((slot) => (
                      <button
                        key={slot.slot_time}
                        type="button"
                        onClick={() => setRescheduleTime(slot.slot_time)}
                        aria-pressed={rescheduleTime === slot.slot_time}
                        className={`rounded-md border px-3 py-2.5 text-sm font-medium transition-colors ${rescheduleTime === slot.slot_time ? "border-primary bg-primary text-primary-foreground" : "border-input hover:border-primary hover:bg-primary/5"}`}
                      >
                        {slot.slot_time}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Não há horários livres nesta data. Escolha outro dia.</p>
                )}
              </div>
              {rescheduleTime && <p className="text-sm text-muted-foreground">Novo horário selecionado: <strong>{rescheduleDate.split("-").reverse().join("/")} às {rescheduleTime}</strong></p>}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel className="w-full sm:w-auto" disabled={rescheduleAppointment.isPending}>Voltar</AlertDialogCancel>
              <AlertDialogAction
                className="w-full sm:w-auto"
                disabled={rescheduleAppointment.isPending || !rescheduleTime || rescheduleSlots.isFetching}
                onClick={(event) => {
                  event.preventDefault();
                  rescheduleAppointment.mutate();
                }}
              >
                {rescheduleAppointment.isPending ? "Remarcando..." : "Confirmar remarcação"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </main>
  );
}
