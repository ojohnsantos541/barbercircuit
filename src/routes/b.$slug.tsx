import { useEffect, useRef, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CheckCircle2, Clock3, MapPin, Phone, Scissors, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { brl } from "@/lib/format";
import { getCatalogPhotoUrl } from "@/lib/catalog-photo";
import { getBarbershopBrandUrl } from "@/lib/barbershop-brand";

export const Route = createFileRoute("/b/$slug")({
  head: ({ params }) => ({
    meta: [
      { title: `Agendamento — ${params.slug} | BarberCircuit` },
      { name: "description", content: "Conheça os serviços e agende seu horário nesta barbearia." },
      { property: "og:title", content: "BarberCircuit — Agendamento online" },
      { property: "og:description", content: "Escolha o serviço, profissional e horário." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PublicBarbershop,
});

type BookingResult = {
  appointment_id: string;
  starts_at: string;
  ends_at: string;
  barber_name: string;
  service_name: string;
  price: number;
};

function localDate(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values["year"]}-${values["month"]}-${values["day"]}`;
}

function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year!, month! - 1, day! + days));
  return value.toISOString().slice(0, 10);
}

function formatBookingDate(value: string, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
}

function PublicBarbershop() {
  const { slug } = Route.useParams();
  const [serviceId, setServiceId] = useState("");
  const [barberId, setBarberId] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerUser, setCustomerUser] = useState<User | null>(null);
  const [customerIsShopOwner, setCustomerIsShopOwner] = useState(false);
  const [customerProfileBlocked, setCustomerProfileBlocked] = useState(false);
  const [booking, setBooking] = useState<BookingResult | null>(null);
  const [bookingError, setBookingError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [shopInactive, setShopInactive] = useState(false);
  const automaticBookingAttemptRef = useRef<string | null>(null);

  // Restore the public booking selection after the customer signs in.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const restoredService = params.get("service");
    const restoredBarber = params.get("barber");
    const restoredDate = params.get("date");
    const restoredTime = params.get("time");
    if (restoredService) setServiceId(restoredService);
    if (restoredBarber) setBarberId(restoredBarber);
    if (restoredDate) setDate(restoredDate);
    if (restoredTime) setTime(restoredTime);
  }, []);

  const { data, isPending, error } = useQuery({
    queryKey: ["public-barbershop", slug],
    queryFn: async () => {
      const { data: shopRows, error: shopError } = await supabase.rpc("get_public_barbershop_by_slug", { _slug: slug });
      if (shopError) throw shopError;
      const shop = shopRows?.[0] ?? null;
      if (!shop) return null;

      const [cover, services, barbers] = await Promise.all([
        supabase.from("barbershops").select("cover_image_url").eq("slug", slug).maybeSingle(),
        supabase.from("services").select("id,name,description,price,duration_minutes,photo_url").eq("barbershop_id", shop.id).eq("active", true).order("name"),
        supabase.from("barbers").select("id,name,specialty,photo_url").eq("barbershop_id", shop.id).eq("active", true).order("name"),
      ]);
      if (cover.error || services.error || barbers.error) throw new Error("Não foi possível carregar os dados públicos desta barbearia.");
      return { shop, coverImageUrl: cover.data?.cover_image_url ?? null, services: services.data ?? [], barbers: barbers.data ?? [] };
    },
  });
  const timezone = data?.shop?.timezone || "America/Sao_Paulo";
  const today = localDate(new Date(), timezone);


  useEffect(() => {
    let active = true;
    const shopId = data?.shop.id ?? null;

    async function syncCustomerSession(nextUser: User | null) {
      if (!active) return;
      if (!nextUser) {
        setCustomerIsShopOwner(false);
        setCustomerUser(null);
        setCustomerName("");
        setCustomerPhone("");
        setCustomerProfileBlocked(false);
        return;
      }

      if (shopId) {
        const { data: ownedShop, error: ownerLookupError } = await supabase
          .from("barbershops")
          .select("id")
          .eq("id", shopId)
          .eq("owner_user_id", nextUser.id)
          .maybeSingle();

        if (!active) return;
        if (ownerLookupError) {
          setCustomerIsShopOwner(false);
          setCustomerUser(null);
          setCustomerName("");
          setCustomerPhone("");
          setCustomerProfileBlocked(true);
          return;
        }
        if (ownedShop) {
          setCustomerIsShopOwner(true);
          setCustomerUser(null);
          setCustomerName("");
          setCustomerPhone("");
          setCustomerProfileBlocked(false);
          return;
        }
      }

      const savedName = nextUser.user_metadata?.["full_name"];
      const savedWhatsApp = nextUser.user_metadata?.["whatsapp"];
      const registrationName =
        typeof savedName === "string" && savedName.trim()
          ? savedName.trim()
          : nextUser.email?.split("@")[0] ?? "";
      const registrationPhone = typeof savedWhatsApp === "string" ? savedWhatsApp : "";

      const { data: registrationRows, error: registrationError } = await supabase.rpc(
        "ensure_my_customer_registration",
        {
          _slug: slug,
          _customer_name: registrationName,
          _customer_phone: registrationPhone,
        },
      );
      if (!active) return;
      const registration = registrationRows?.[0];
      setCustomerProfileBlocked(
        Boolean(registrationError) ||
          !registration ||
          !["created", "linked", "already_linked"].includes(registration.status),
      );
      setCustomerIsShopOwner(false);
      setCustomerUser(nextUser);
      setCustomerName(registration?.customer_name || registrationName);
      setCustomerPhone(registration?.customer_phone || registrationPhone);
    }

    void supabase.auth.getUser().then(({ data: authData }) => syncCustomerSession(authData.user));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncCustomerSession(session?.user ?? null);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [data?.shop.id, slug]);

  useEffect(() => {
    const shopId = data?.shop.id;
    if (!shopId) return;

    const channel = supabase
      .channel(`barbershop-status:${shopId}`, { config: { private: false } })
      .on("broadcast", { event: "shop_status_changed" }, (payload) => {
        setShopInactive(payload["is_active"] === false);
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [data?.shop.id]);

  const slotsQuery = useQuery({
    queryKey: ["public-booking-slots", slug, barberId, serviceId, date],
    enabled: Boolean(barberId && serviceId && date),
    queryFn: async () => {
      const { data: slots, error: slotsError } = await supabase.rpc("get_public_booking_slots", {
        _slug: slug,
        _barber_id: barberId,
        _service_id: serviceId,
        _date: date,
      });
      if (slotsError) throw slotsError;
      return slots ?? [];
    },
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });

  async function confirmBooking() {
    if (!customerUser || submitting || booking) return;
    setBookingError("");
    setSubmitting(true);
    try {
      if (customerProfileBlocked) {
        throw new Error("Não foi possível confirmar seu cadastro nesta barbearia. Fale com a equipe antes de continuar.");
      }
      const { data: result, error: createError } = await supabase.rpc("create_customer_booking", {
        _slug: slug,
        _barber_id: barberId,
        _service_id: serviceId,
        _date: date,
        _time: time,
        _customer_name: customerName.trim(),
        _customer_phone: customerPhone,
      });
      if (createError) throw createError;
      const confirmed = result?.[0] as BookingResult | undefined;
      if (!confirmed) throw new Error("Não foi possível confirmar o agendamento. Escolha outro horário.");
      setBooking(confirmed);
      setTime("");
      const cleanUrl = new URL(window.location.href);
      ["service", "barber", "date", "time"].forEach((key) => cleanUrl.searchParams.delete(key));
      window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      await slotsQuery.refetch();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      setBookingError(
        message.includes("BILLING_ACCESS_EXPIRED")
          ? "Esta barbearia está temporariamente sem receber novos agendamentos. Entre em contato diretamente com o estabelecimento."
          : message || "Não foi possível concluir o agendamento. Tente novamente.",
      );
      await slotsQuery.refetch();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBookingError("");
    if (!customerUser) {
      const destination = new URL(`/b/${slug}`, window.location.origin);
      destination.searchParams.set("service", serviceId);
      destination.searchParams.set("barber", barberId);
      destination.searchParams.set("date", date);
      destination.searchParams.set("time", time);
      if (customerIsShopOwner) await supabase.auth.signOut();
      window.location.assign(`/cliente/entrar?redirect=${encodeURIComponent(destination.pathname + destination.search)}`);
      return;
    }
    await confirmBooking();
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasRestoredIntent = ["service", "barber", "date", "time"].every((key) => Boolean(params.get(key)));
    if (!hasRestoredIntent || !customerUser || customerProfileBlocked || !serviceId || !barberId || !date || !time || booking || submitting) return;
    const intentKey = [customerUser.id, slug, serviceId, barberId, date, time].join(":");
    if (automaticBookingAttemptRef.current === intentKey) return;
    automaticBookingAttemptRef.current = intentKey;
    void confirmBooking();
  }, [confirmBooking, customerUser, customerProfileBlocked, serviceId, barberId, date, time, booking, submitting, slug]);

  if (isPending) return <main className="grid min-h-screen place-items-center p-6 text-muted-foreground">Carregando barbearia...</main>;
  if (error) return <main className="grid min-h-screen place-items-center p-6"><div role="alert" className="panel max-w-lg p-8 text-center text-destructive">{error instanceof Error ? error.message : "Não foi possível carregar esta página."}</div></main>;
  if (!data) return <main className="grid min-h-screen place-items-center p-6"><div className="panel max-w-lg p-8 text-center"><h1 className="text-2xl font-semibold">Barbearia não encontrada</h1><p className="mt-2 text-sm text-muted-foreground">Confira se o link está correto.</p></div></main>;
  if (shopInactive) return <main className="grid min-h-screen place-items-center p-6"><div className="panel max-w-lg p-8 text-center"><h1 className="text-2xl font-semibold">Barbearia temporariamente indisponível</h1><p className="mt-2 text-sm text-muted-foreground">Este estabelecimento não está recebendo agendamentos no momento.</p></div></main>;

  const { shop, coverImageUrl, services, barbers } = data;
  const logoUrl = getBarbershopBrandUrl(shop.logo_url, shop.id, "logo");
  const protectedCoverImageUrl = getBarbershopBrandUrl(coverImageUrl, shop.id, "cover");
  const weekdays = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
  const selectedService = services.find((service) => service.id === serviceId);
  const selectedBarber = barbers.find((barber) => barber.id === barberId);
  const selectableDates = Array.from({ length: 60 }, (_, index) => addDays(today, index));

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto max-w-5xl px-4 pb-6 pt-4 sm:px-6">
          <div className="mb-3 flex justify-end">
            {customerUser && <Button asChild size="sm" className="bg-gold text-zinc-950 font-semibold shadow-sm hover:bg-gold/90"><Link to="/minha-conta">Acessar minha conta</Link></Button>}
          </div>
          <div className="relative isolate flex min-h-64 items-end overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-800 to-primary/40 p-6 text-white shadow-sm sm:min-h-80 sm:p-9">
            {protectedCoverImageUrl && <img src={protectedCoverImageUrl} alt={`Ambiente da ${shop.name}`} className="absolute inset-0 -z-20 h-full w-full object-cover" />}
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/35 to-black/10" />
            <div className="max-w-3xl">
              {logoUrl && <img src={logoUrl} alt={`Logotipo de ${shop.name}`} className="mb-4 h-14 w-14 rounded-xl border border-white/30 bg-white object-contain p-1.5 shadow" />}
              <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{shop.name}</h1>
              {shop.slogan && <p className="mt-2 max-w-2xl text-base text-white/85 sm:text-lg">{shop.slogan}</p>}
              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/90">
                {shop.address && <span className="inline-flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0" />{shop.address}</span>}
                {shop.phone && <a href={`tel:${shop.phone.replace(/[^+0-9]/g, "")}`} className="inline-flex items-center gap-2 hover:text-white"><Phone className="h-4 w-4" />{shop.phone}</a>}
              </div>
              <Button asChild className="mt-6 bg-white text-zinc-950 hover:bg-white/90"><a href="#agendamento"><CalendarDays className="mr-2 h-4 w-4" />Agendar agora</a></Button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-10 px-5 py-8">
        <section className="panel p-5 md:p-6">
          <div className="mb-4 flex items-center gap-2">
            <Clock3 className="h-5 w-5 text-primary" />
            <h2 className="text-xl font-semibold">Horário de funcionamento</h2>
          </div>
          {shop.public_hours_text?.trim() ? (
            <p className="whitespace-pre-line text-sm leading-7 text-muted-foreground">{shop.public_hours_text}</p>
          ) : (
            <p className="text-sm text-muted-foreground">Horários de funcionamento ainda não informados.</p>
          )}
        </section>

        <section id="agendamento" className="panel scroll-mt-6 p-5 md:p-7">
          <div className="mb-6">
            <h2 className="text-2xl font-semibold">Agende seu horário online</h2>
            <p className="mt-2 text-sm text-muted-foreground">Escolha o serviço, o profissional, a data e um horário disponível.</p>
          </div>

          {booking ? (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-5" role="status">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-7 w-7 text-primary" />
                <div>
                  <h3 className="text-lg font-semibold">Agendamento confirmado!</h3>
                  <p className="text-sm text-muted-foreground">Seu horário já foi registrado na agenda.</p>
                </div>
              </div>
              <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-muted-foreground">Serviço</dt><dd className="font-medium">{booking.service_name}</dd></div>
                <div><dt className="text-muted-foreground">Profissional</dt><dd className="font-medium">{booking.barber_name}</dd></div>
                <div><dt className="text-muted-foreground">Data e horário</dt><dd className="font-medium">{formatBookingDate(booking.starts_at, timezone)}</dd></div>
                <div><dt className="text-muted-foreground">Valor</dt><dd className="font-medium">{brl(Number(booking.price))}</dd></div>
              </dl>
              <p className="mt-4 text-xs text-muted-foreground">Código da reserva: {booking.appointment_id.slice(0, 8).toUpperCase()}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button onClick={() => { setBooking(null); setTime(""); }}>Fazer outro agendamento</Button>
                <Button asChild variant="outline"><Link to="/minha-conta">Minha Conta</Link></Button>
              </div>
            </div>
          ) : services.length === 0 || barbers.length === 0 ? (
            <div className="rounded-lg border p-4 text-sm text-muted-foreground">Esta barbearia ainda não possui serviços ou profissionais ativos para agendamento.</div>
          ) : (
            <form className="space-y-6" onSubmit={handleBooking}>
              {customerProfileBlocked && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Não foi possível confirmar a vinculação do seu cadastro. Para proteger seus dados e evitar duplicidade, fale com a barbearia antes de continuar.</p>}

              <div className="space-y-8">
                <section className="space-y-3" aria-labelledby="booking-service-title">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <h3 id="booking-service-title" className="text-lg font-semibold">Escolha seu serviço</h3>
                      <p className="text-sm text-muted-foreground">O que vamos fazer hoje?</p>
                    </div>
                    <span className="text-xs text-muted-foreground">Deslize →</span>
                  </div>
                  <div className="-mx-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-2 pb-3 [scrollbar-width:thin]" role="region" aria-label="Serviços; deslize horizontalmente para navegar">
                    {services.map((service) => {
                      const selected = serviceId === service.id;
                      const photo = getCatalogPhotoUrl(service.photo_url, shop.id, "service", service.id);
                      return (
                        <button key={service.id} type="button" onClick={() => { setServiceId(service.id); setTime(""); setBookingError(""); }} aria-pressed={selected} className={`w-[min(76vw,250px)] min-w-[min(76vw,250px)] snap-start overflow-hidden rounded-2xl border text-left transition-all hover:border-primary ${selected ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border bg-card"}`}>
                          <span className="block h-32 overflow-hidden bg-muted">
                            {photo ? <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" /> : <span className="grid h-full place-items-center"><Scissors className="h-9 w-9 text-muted-foreground" /></span>}
                          </span>
                          <span className="flex items-start justify-between gap-2 p-3">
                            <span className="min-w-0">
                              <span className="block font-semibold">{service.name}</span>
                              <span className="mt-1 block text-xs text-muted-foreground">{service.duration_minutes} min</span>
                              <span className="mt-2 block font-semibold text-primary">{brl(Number(service.price))}</span>
                            </span>
                            {selected && <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className={`space-y-3 transition-opacity ${serviceId ? "opacity-100" : "opacity-55"}`} aria-labelledby="booking-barber-title">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <h3 id="booking-barber-title" className="text-lg font-semibold">Escolha o profissional</h3>
                      <p className="text-sm text-muted-foreground">{serviceId ? "Quem você prefere?" : "Escolha um serviço primeiro."}</p>
                    </div>
                    <span className="text-xs text-muted-foreground">Deslize →</span>
                  </div>
                  <div className="-mx-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-2 pb-3 [scrollbar-width:thin]" role="region" aria-label="Profissionais; deslize horizontalmente para navegar">
                    {barbers.map((barber) => {
                      const selected = barberId === barber.id;
                      const photo = getCatalogPhotoUrl(barber.photo_url, shop.id, "barber", barber.id);
                      return (
                        <button key={barber.id} type="button" disabled={!serviceId} onClick={() => { setBarberId(barber.id); setTime(""); setBookingError(""); }} aria-pressed={selected} className={`flex w-[min(64vw,190px)] min-w-[min(64vw,190px)] snap-start flex-col items-center rounded-2xl border p-4 text-center transition-all disabled:cursor-not-allowed ${selected ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border bg-card hover:border-primary"}`}>
                          <span className="mb-3 grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-muted">
                            {photo ? <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" /> : <Users className="h-8 w-8 text-muted-foreground" />}
                          </span>
                          <span className="font-semibold">{barber.name}</span>
                          <span className="mt-1 text-xs text-muted-foreground">{barber.specialty || "Profissional"}</span>
                          {selected && <CheckCircle2 className="mt-2 h-5 w-5 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className={`space-y-3 transition-opacity ${barberId ? "opacity-100" : "opacity-55"}`} aria-labelledby="booking-date-title">
                  <div>
                    <h3 id="booking-date-title" className="text-lg font-semibold">Qual dia fica melhor?</h3>
                    <p className="text-sm text-muted-foreground">Arraste os dias para encontrar a melhor data.</p>
                  </div>
                  <div className="-mx-2 flex snap-x snap-mandatory gap-2 overflow-x-auto px-2 pb-3 [scrollbar-width:thin]" role="region" aria-label="Dias disponíveis para agendamento; deslize horizontalmente">
                    {selectableDates.map((day) => {
                      const selected = date === day;
                      const parsed = new Date(`${day}T12:00:00`);
                      const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "America/Sao_Paulo" }).format(parsed).replace(".", "");
                      return (
                        <button key={day} type="button" disabled={!barberId} onClick={() => { setDate(day); setTime(""); setBookingError(""); }} aria-pressed={selected} className={`flex min-w-[68px] snap-start flex-col items-center rounded-xl border px-3 py-3 transition-all disabled:cursor-not-allowed ${selected ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-card hover:border-primary"}`}>
                          <span className="text-xs capitalize">{weekday}</span>
                          <span className="mt-1 text-xl font-bold">{day.slice(-2)}</span>
                          <span className="text-[11px]">{new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "America/Sao_Paulo" }).format(parsed).replace(".", "")}</span>
                        </button>
                      );
                    })}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                    <CalendarDays className="h-4 w-4" />
                    <span>Ou escolha outra data:</span>
                    <Input className="h-9 w-auto" type="date" min={today} max={addDays(today, 60)} value={date} disabled={!barberId} onChange={(event) => { setDate(event.target.value); setTime(""); setBookingError(""); }} />
                  </label>
                </section>

                {date && (
                  <section className="space-y-3" aria-labelledby="booking-time-title">
                    <div>
                      <h3 id="booking-time-title" className="text-lg font-semibold">Horários disponíveis</h3>
                      <p className="text-sm text-muted-foreground">{new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "America/Sao_Paulo" }).format(new Date(`${date}T12:00:00`))}</p>
                    </div>
                    {slotsQuery.isFetching ? <div className="rounded-lg border p-5 text-center text-sm text-muted-foreground">Consultando a agenda...</div>
                      : slotsQuery.error ? <p role="alert" className="text-sm text-destructive">Não foi possível consultar os horários. Atualize a página e tente novamente.</p>
                      : slotsQuery.data?.length ? (
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {slotsQuery.data.map((slot) => (
                            <button key={slot.slot_time} type="button" onClick={() => { setTime(slot.slot_time); setBookingError(""); }} aria-pressed={time === slot.slot_time} className={`min-h-12 rounded-xl border px-3 py-3 text-sm font-semibold transition-colors ${time === slot.slot_time ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-input hover:border-primary hover:bg-primary/5"}`}>
                              {slot.slot_time}
                            </button>
                          ))}
                        </div>
                      ) : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Não há horários livres neste dia. Experimente outra data.</p>}
                  </section>
                )}

                {bookingError && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{bookingError}</p>}

                {(selectedService || selectedBarber || date || time) && (
                  <div className="rounded-xl border bg-muted/30 p-4 text-sm">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="font-semibold">Seu agendamento</span>
                      <span className="text-xs text-muted-foreground">Resumo</span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between gap-3"><span className="text-muted-foreground">Serviço</span><span className="text-right font-medium">{selectedService?.name ?? "A selecionar"}</span></div>
                      <div className="flex justify-between gap-3"><span className="text-muted-foreground">Profissional</span><span className="text-right font-medium">{selectedBarber?.name ?? "A selecionar"}</span></div>
                      <div className="flex justify-between gap-3"><span className="text-muted-foreground">Data e horário</span><span className="text-right font-medium">{date ? `${date.split("-").reverse().join("/")}${time ? ` às ${time}` : ""}` : "A selecionar"}</span></div>
                      <div className="flex justify-between border-t pt-3"><span className="font-semibold">Total</span><span className="font-display text-lg font-semibold text-primary">{selectedService ? brl(Number(selectedService.price)) : "—"}</span></div>
                    </div>
                  </div>
                )}

                {!customerUser && time && (
                  <p className="rounded-md border border-primary/20 bg-primary/5 p-3 text-sm text-muted-foreground">Só falta entrar ou criar sua conta para confirmar. Suas escolhas ficam salvas.</p>
                )}
                {time && (
                  <Button type="submit" className="w-full" disabled={submitting || (Boolean(customerUser) && customerProfileBlocked) || !serviceId || !barberId || !date || !time || (Boolean(customerUser) && (!customerName.trim() || customerPhone.replace(/\D/g, "").length < 10)) || slotsQuery.isFetching}>
                    {submitting ? "Confirmando..." : customerUser ? "Confirmar agendamento" : "Entrar para confirmar"}
                  </Button>
                )}
              </div>
              <p className="text-center text-xs text-muted-foreground">Você poderá consultar seu agendamento em Minha Conta.</p>
            </form>
          )}
        </section>

        <section aria-labelledby="public-services-title">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2"><Scissors className="h-5 w-5 text-primary" /><h2 id="public-services-title" className="text-2xl font-semibold">Nossos serviços</h2></div>
            <span className="text-xs text-muted-foreground">Deslize para ver mais</span>
          </div>
          {services.length === 0 ? <div className="panel p-6 text-sm text-muted-foreground">Nenhum serviço ativo cadastrado.</div> : (
            <div className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-4 [scrollbar-width:thin] sm:-mx-6 sm:px-6" role="region" aria-label="Serviços disponíveis; deslize horizontalmente para navegar">
              {services.map((service) => (
                <article key={service.id} className="panel w-[min(82vw,290px)] min-w-[min(82vw,290px)] snap-start p-5 text-left">
                  <div className="flex min-h-24 flex-col">
                    <div className="mb-4 flex justify-center">
                      <div className="grid h-28 w-28 place-items-center overflow-hidden rounded-full border-2 border-border bg-muted shadow-sm">
                        {getCatalogPhotoUrl(service.photo_url, shop.id, "service", service.id) ? <img src={getCatalogPhotoUrl(service.photo_url, shop.id, "service", service.id) ?? undefined} alt={`Foto do serviço ${service.name}`} className="h-full w-full rounded-full object-cover" loading="lazy" /> : <div className="grid h-full w-full place-items-center rounded-full bg-gold text-2xl font-bold text-primary-foreground"><Scissors className="h-8 w-8" /></div>}
                      </div>
                    </div>
                    <h3 className="font-semibold">{service.name}</h3>
                    {service.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{service.description}</p>}
                    <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                      <span className="text-xs text-muted-foreground">{service.duration_minutes} minutos</span>
                      <span className="font-display text-xl text-gold">{brl(Number(service.price))}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="public-barbers-title">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" /><h2 id="public-barbers-title" className="text-2xl font-semibold">Nossa equipe</h2></div>
            <span className="text-xs text-muted-foreground">Deslize para ver mais</span>
          </div>
          {barbers.length === 0 ? <div className="panel p-6 text-sm text-muted-foreground">Nenhum profissional ativo cadastrado.</div> : (
            <div className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-4 [scrollbar-width:thin] sm:-mx-6 sm:px-6" role="region" aria-label="Profissionais disponíveis; deslize horizontalmente para navegar">
              {barbers.map((barber) => (
                <article key={barber.id} className="panel w-[min(82vw,290px)] min-w-[min(82vw,290px)] snap-start p-5 text-left">
                  <div className="flex min-h-24 flex-col">
                    <div className="mb-4 flex justify-center">
                      <div className="grid h-28 w-28 place-items-center overflow-hidden rounded-full border-2 border-border bg-muted shadow-sm">
                        {getCatalogPhotoUrl(barber.photo_url, shop.id, "barber", barber.id) ? <img src={getCatalogPhotoUrl(barber.photo_url, shop.id, "barber", barber.id) ?? undefined} alt={`Foto de ${barber.name}`} className="h-full w-full rounded-full object-cover" loading="lazy" /> : <div className="grid h-full w-full place-items-center rounded-full bg-gold text-2xl font-bold text-primary-foreground">{barber.name.split(/\\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("")}</div>}
                      </div>
                    </div>
                    <h3 className="font-semibold">{barber.name}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{barber.specialty || "Profissional"}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">Página oficial de {shop.name} · BarberCircuit</footer>
    </div>
  );
}
