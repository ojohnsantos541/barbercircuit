import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Bell, BellRing, Check, Loader2, Smartphone, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { catalogQuery } from "@/lib/catalog-query";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";

type Notice = Tables<"notifications">;

export function NotificationCenter({ shopId }: { shopId: string }) {
  const { data: catalog } = useQuery(catalogQuery);
  const timezone = catalog?.timezone || "America/Sao_Paulo";
  const [items, setItems] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearPending, setClearPending] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("barbercircuit-notification-sound");
    if (saved !== null) {
      const enabled = saved !== "false";
      setSoundEnabled(enabled);
      soundEnabledRef.current = enabled;
    }
  }, []);

  function playBellSound() {
    const context = audioContextRef.current;
    if (!context || context.state !== "running") return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(1046, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.44);
  }

  async function toggleSound() {
    if (soundEnabled && audioContextRef.current?.state === "running") {
      setSoundEnabled(false);
      soundEnabledRef.current = false;
      window.localStorage.setItem("barbercircuit-notification-sound", "false");
      return;
    }
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) {
      toast.error("Este navegador não oferece suporte ao som de notificações.");
      return;
    }
    try {
      if (!audioContextRef.current) audioContextRef.current = new AudioContextConstructor();
      await audioContextRef.current.resume();
      setSoundEnabled(true);
      soundEnabledRef.current = true;
      window.localStorage.setItem("barbercircuit-notification-sound", "true");
      playBellSound();
    } catch {
      toast.error("Não foi possível ativar o som neste dispositivo.");
    }
  }
  const unreadCount = items.filter((item) => !item.read_at).length;

  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    if ("Notification" in window) setPermission(Notification.permission);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.warn("Não foi possível registrar o service worker:", error);
      });
    }

    const loadNotifications = async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("barbershop_id", shopId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) {
        console.warn("Não foi possível carregar as notificações:", error.message);
        return;
      }
      if (active && data) {
        setItems((current) => {
          const merged = new Map(current.map((item) => [item.id, item]));
          for (const notice of data) {
            if (!merged.has(notice.id)) merged.set(notice.id, notice);
          }
          return [...merged.values()]
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            .slice(0, 30);
        });
      }
    };

    void loadNotifications();
    // Each effect instance needs its own channel: React StrictMode can mount, clean up,
    // and remount effects immediately during development.
    const channelId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(`barbercircuit-notifications-${shopId}-${channelId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `barbershop_id=eq.${shopId}` },
        (payload) => {
          const notice = payload.new as Notice;
          setItems((current) => [notice, ...current.filter((item) => item.id !== notice.id)].slice(0, 30));
          if (soundEnabledRef.current) playBellSound();
          toast(notice.title, {
            description: notice.message,
            duration: 5000,
            action: { label: "Abrir agenda", onClick: () => { window.location.href = "/painel/agendamentos"; } },
          });
          if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
            try {
              new Notification(notice.title, { body: notice.message, icon: "/favicon.ico", tag: notice.id });
            } catch (error) {
              console.warn("Não foi possível exibir a notificação do navegador:", error);
            }
          }
        },
      )
      .subscribe((status, error) => {
        if (status === "SUBSCRIBED") {
          console.info("Canal de notificações conectado.");
          // Reconcile after the subscription is active so inserts created while
          // the initial query/channel connection was starting are not missed.
          void loadNotifications();
          return;
        }

        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          console.warn("Canal de notificações indisponível:", status, error ?? "");
        }
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [shopId]);

  async function markRead(id: string) {
    const now = new Date().toISOString();
    const { error } = await supabase.from("notifications").update({ read_at: now }).eq("id", id).eq("barbershop_id", shopId);
    if (error) {
      toast.error("Não foi possível atualizar a notificação.");
      return;
    }
    setItems((current) => current.map((item) => item.id === id ? { ...item, read_at: now } : item));
  }

  async function markAllRead() {
    const now = new Date().toISOString();
    const { error } = await supabase.from("notifications").update({ read_at: now }).eq("barbershop_id", shopId).is("read_at", null);
    if (error) {
      toast.error("Não foi possível atualizar as notificações.");
      return;
    }
    setItems((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? now })));
  }

  async function clearAllNotifications() {
    if (clearPending) return;
    setClearPending(true);
    const { error } = await supabase
      .from("notifications")
      .delete()
      .eq("barbershop_id", shopId);
    if (error) {
      console.warn("Não foi possível limpar as notificações:", error.message);
      toast.error("Não foi possível limpar as notificações.");
      setClearPending(false);
      return;
    }
    setItems([]);
    setClearConfirmOpen(false);
    setClearPending(false);
    toast.success("Todas as notificações foram apagadas.");
  }

  async function enableNotifications() {
    if (!("Notification" in window)) {
      toast.error("Este navegador não oferece suporte a notificações.");
      return;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted") toast.success("Notificações do navegador ativadas.");
    else toast.info("A permissão não foi concedida. Você pode alterá-la nas configurações do navegador.");
  }

  function toggleNotifications() {
    setOpen((value) => !value);
  }

  return (
    <div className="relative">
      <Button variant="ghost" size="icon" aria-label={`Notificações, ${unreadCount} não lidas`} onClick={() => void toggleNotifications()} className="relative">
        {unreadCount > 0 ? <BellRing className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
        {unreadCount > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">{unreadCount > 9 ? "9+" : unreadCount}</span>}
      </Button>
      {open && (
        <div className="fixed right-2 top-16 z-50 max-h-[calc(100dvh-5rem)] w-[min(22rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border bg-card p-3 shadow-xl">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold">Notificações</div>
            <div className="flex flex-wrap items-center justify-end gap-1">
              <Button size="sm" variant="ghost" onClick={() => void toggleSound()} aria-label={soundEnabled && audioContextRef.current?.state === "running" ? "Silenciar som das notificações" : "Ativar som das notificações"}>
                {soundEnabled && audioContextRef.current?.state === "running" ? <Volume2 className="mr-1 h-3.5 w-3.5" /> : <VolumeX className="mr-1 h-3.5 w-3.5" />}
                {soundEnabled && audioContextRef.current?.state === "running" ? "Som ligado" : "Ativar som"}
              </Button>
              {unreadCount > 0 && <Button size="sm" variant="ghost" onClick={() => void markAllRead()}>Marcar todas como lidas</Button>}
              {items.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setClearConfirmOpen(true)} className="text-destructive hover:text-destructive">
                  <Trash2 className="mr-1 h-3.5 w-3.5" /> Limpar
                </Button>
              )}
              <Button size="icon" variant="ghost" aria-label="Fechar central de notificações" title="Fechar" onClick={() => setOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
          {permission !== "granted" && (
            <div className="mb-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
              <div className="flex items-center gap-2 text-sm font-medium"><Smartphone className="h-4 w-4 text-primary" /> Alertas neste dispositivo</div>
              <p className="mt-1 text-xs text-muted-foreground">Ative para receber alertas enquanto o painel estiver aberto em segundo plano. Para alertas com o painel fechado, será necessário configurar o envio Web Push.</p>
              <Button size="sm" className="mt-2 w-full" onClick={enableNotifications}>Ativar notificações</Button>
            </div>
          )}
          {items.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma notificação por enquanto.</p> : (
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {items.map((item) => (
                <div key={item.id} className={`rounded-lg p-3 ${item.read_at ? "bg-secondary/50" : "bg-secondary/90"}`}>
                  <div className="flex items-start gap-2">
                    {!item.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{item.title}</div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{item.message}</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-[10px] text-muted-foreground">{new Date(item.created_at).toLocaleString("pt-BR", { timeZone: timezone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                        <Link to="/painel/agendamentos" onClick={() => { void markRead(item.id); setOpen(false); }} className="text-xs text-primary hover:underline">Abrir agenda</Link>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 flex items-center gap-2 border-t pt-2 text-[11px] text-muted-foreground"><Check className="h-3 w-3 text-success" /> Avisos salvos no sistema</div>
        </div>
      )}
      <AlertDialog open={clearConfirmOpen} onOpenChange={(nextOpen) => { if (!clearPending) setClearConfirmOpen(nextOpen); }}>
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-xl">
          <AlertDialogHeader className="items-center text-center sm:items-start sm:text-left">
            <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive"><AlertTriangle className="h-6 w-6" /></div>
            <AlertDialogTitle>Limpar notificações?</AlertDialogTitle>
            <AlertDialogDescription>Tem certeza de que deseja apagar todas as notificações? Seus agendamentos continuarão salvos e não serão alterados.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel disabled={clearPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={clearPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => { event.preventDefault(); void clearAllNotifications(); }}
            >
              {clearPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {clearPending ? "Limpando..." : "Limpar notificações"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
