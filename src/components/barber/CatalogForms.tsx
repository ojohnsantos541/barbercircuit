import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Trash2, Copy, RefreshCw, Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { catalogQuery, type Barber, type Service, type Catalog } from "@/lib/catalog-query";
import { supabase } from "@/integrations/supabase/client";
import { deleteCatalogItem, saveBarber, saveService, rotateBarberAgendaToken } from "@/lib/catalog.functions";

function message(e: unknown) { return e instanceof Error ? e.message.replace(/^.*?:\s(?=[A-ZÁ-Ú])/, "") : "Tente novamente."; }
function useInvalidate() { const qc = useQueryClient(); return () => qc.invalidateQueries({ queryKey: catalogQuery.queryKey }); }

function Field({ label, children }: { label: string; children: ReactNode }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>; }

async function createCircularCrop(file: File, zoom: number, horizontal: number, vertical: number): Promise<File> {
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Não foi possível abrir essa imagem."));
      image.src = objectUrl;
    });
    const size = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
    const left = (image.naturalWidth - size) * (horizontal / 100);
    const top = (image.naturalHeight - size) * (vertical / 100);
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 640;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível ajustar a imagem.");
    context.drawImage(image, left, top, size, size, 0, 0, 640, 640);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Não foi possível preparar a foto.")), "image/jpeg", 0.9);
    });
    return new File([blob], file.name.replace(/\\.[^.]+$/, "") + "-perfil.jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}


async function createServiceCrop(file: File, zoom: number, horizontal: number, vertical: number): Promise<File> {
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Não foi possível abrir essa imagem."));
      image.src = objectUrl;
    });
    const aspect = 16 / 9;
    const sourceAspect = image.naturalWidth / image.naturalHeight;
    let width = image.naturalWidth;
    let height = image.naturalHeight;
    if (sourceAspect > aspect) width = height * aspect;
    else height = width / aspect;
    width /= zoom;
    height /= zoom;
    const left = (image.naturalWidth - width) * (horizontal / 100);
    const top = (image.naturalHeight - height) * (vertical / 100);
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível ajustar a imagem.");
    context.drawImage(image, left, top, width, height, 0, 0, 1280, 720);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Não foi possível preparar a imagem.")), "image/jpeg", 0.9);
    });
    return new File([blob], file.name.replace(/\\.[^.]+$/, "") + "-servico.jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}


export function ServiceDialog({ service, trigger }: { service?: Service; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", description: "", price: "", duration: "30", active: true, photo_url: null as string | null });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoZoom, setPhotoZoom] = useState(1);
  const [photoX, setPhotoX] = useState(50);
  const [photoY, setPhotoY] = useState(50);
  const [photoPreview, setPhotoPreview] = useState<string | null>(service?.photo_url ?? null);
  const gesturePointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ distance: number; zoom: number } | null>(null);
  function handlePhotoPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const points = gesturePointers.current;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size === 2) {
      const [first, second] = Array.from(points.values());
      pinchStart.current = { distance: Math.hypot(second!.x - first!.x, second!.y - first!.y), zoom: photoZoom };
    }
  }
  function handlePhotoPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const points = gesturePointers.current;
    const previous = points.get(event.pointerId);
    if (!previous) return;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size >= 2 && pinchStart.current) {
      const [first, second] = Array.from(points.values());
      const distance = Math.hypot(second!.x - first!.x, second!.y - first!.y);
      setPhotoZoom(Math.min(3, Math.max(1, pinchStart.current.zoom * distance / Math.max(1, pinchStart.current.distance))));
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    setPhotoX((value) => Math.min(100, Math.max(0, value - (event.clientX - previous.x) / bounds.width * 100)));
    setPhotoY((value) => Math.min(100, Math.max(0, value - (event.clientY - previous.y) / bounds.height * 100)));
  }
  function handlePhotoPointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    gesturePointers.current.delete(event.pointerId);
    pinchStart.current = null;
  }
  const save = useServerFn(saveService); const invalidate = useInvalidate();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!photoFile) { setPhotoPreview(f.photo_url); return; }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile, f.photo_url]);
  const m = useMutation({
    mutationFn: async ({ data, file }: { data: Omit<typeof f, "price" | "duration"> & { id?: string; price: number; duration_minutes: number }; file: File | null }) => {
      const catalog = queryClient.getQueryData<Catalog>(catalogQuery.queryKey);
      if (!catalog?.shopId) throw new Error("Não foi possível identificar sua barbearia.");
      const saved = await save({ data });
      if (!file) return saved;
      const croppedFile = await createServiceCrop(file, photoZoom, photoX, photoY);
      const path = catalog.shopId + "/" + saved.id + "/" + crypto.randomUUID() + ".jpg";
      const { error: uploadError } = await supabase.storage.from("service-photos").upload(path, croppedFile, { contentType: croppedFile.type, upsert: false });
      if (uploadError) throw new Error("Não foi possível enviar a imagem. Tente novamente.");
      const { data: publicData } = supabase.storage.from("service-photos").getPublicUrl(path);
      const updated = await save({ data: { ...data, id: saved.id, photo_url: publicData.publicUrl } });
      const oldPath = service?.photo_url?.split("/service-photos/")[1];
      if (oldPath) await supabase.storage.from("service-photos").remove([decodeURIComponent(oldPath)]);
      return updated;
    },
    onSuccess: async () => { await invalidate(); toast.success(service ? "Serviço atualizado." : "Serviço cadastrado."); setOpen(false); setPhotoFile(null); },
    onError: (e) => toast.error(message(e)),
  });
  function reset() {
    setF({ name: service?.name ?? "", description: service?.description ?? "", price: service ? String(service.price).replace(".", ",") : "", duration: String(service?.duration_minutes ?? 30), active: service?.active ?? true, photo_url: service?.photo_url ?? null });
    setPhotoFile(null); setPhotoZoom(1); setPhotoX(50); setPhotoY(50);
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const price = Number(f.price.replace(/\\./g, "").replace(",", ".")); const duration = Number(f.duration);
    if (!f.name.trim()) { toast.error("Informe o nome do serviço."); return; }
    if (!Number.isFinite(price) || price < 0) { toast.error("Informe um preço válido."); return; }
    if (!Number.isInteger(duration) || duration <= 0) { toast.error("Informe uma duração válida."); return; }
    if (photoFile && (!["image/jpeg", "image/png", "image/webp"].includes(photoFile.type) || photoFile.size > 5 * 1024 * 1024)) { toast.error("Escolha JPG, PNG ou WebP de até 5 MB."); return; }
    m.mutate({ data: { ...(service ? { id: service.id } : {}), ...f, price, duration_minutes: duration }, file: photoFile });
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) reset(); setOpen(o); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto"><form onSubmit={submit} className="space-y-4">
        <DialogHeader><DialogTitle>{service ? "Editar serviço" : "Novo serviço"}</DialogTitle><DialogDescription>Informações e imagem exibidas aos seus clientes.</DialogDescription></DialogHeader>
        <div className="space-y-3 rounded-xl border p-3">
          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <div className="flex w-full flex-col items-center gap-2 sm:w-auto">
              <div className="relative aspect-video w-full max-w-xs touch-none select-none overflow-hidden rounded-lg border bg-muted cursor-grab active:cursor-grabbing"
                onPointerDown={handlePhotoPointerDown} onPointerMove={handlePhotoPointerMove} onPointerUp={handlePhotoPointerEnd} onPointerCancel={handlePhotoPointerEnd} onLostPointerCapture={handlePhotoPointerEnd}
                aria-label="Ajuste a imagem arrastando com um dedo ou usando dois dedos para zoom">
                {photoPreview ? <img src={photoPreview} alt="Prévia da imagem do serviço" draggable={false} className="pointer-events-none h-full w-full object-cover" style={{ objectPosition: photoX + "% " + photoY + "%", transform: "scale(" + photoZoom + ")" }} /> : <Camera className="absolute inset-0 m-auto h-8 w-8 text-muted-foreground" />}
              </div>
              {photoFile && <p className="text-center text-xs text-muted-foreground">Arraste para posicionar · Abra ou feche dois dedos para ajustar o zoom</p>}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <Label htmlFor="service-photo">Foto do serviço</Label>
              <Input id="service-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)) { toast.error("Escolha JPG, PNG ou WebP de até 5 MB."); e.target.value = ""; return; }
                setPhotoFile(file); setPhotoZoom(1); setPhotoX(50); setPhotoY(50);
              }} />
              <p className="text-xs text-muted-foreground">JPG, PNG ou WebP · máximo 5 MB · imagem horizontal 16:9.</p>
            </div>
          </div>
          {photoFile && <div className="flex flex-wrap items-center justify-center gap-3 rounded-lg bg-muted/40 p-3">
            <span className="text-xs text-muted-foreground">Zoom: {photoZoom.toFixed(1)}×</span>
            <Button type="button" size="sm" variant="outline" onClick={() => { setPhotoZoom(1); setPhotoX(50); setPhotoY(50); }}>Restaurar enquadramento</Button>
          </div>}
        </div>
        <Field label="Nome"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Descrição"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Preço (R$)"><Input inputMode="decimal" placeholder="50,00" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field><Field label="Duração (min)"><Input type="number" min={1} value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} /></Field></div>
        <label className="flex items-center justify-between rounded-lg border p-3 text-sm">Disponível para agendamento<Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} /></label>
        <DialogFooter><Button type="submit" disabled={m.isPending}>{m.isPending && <Loader2 className="animate-spin" />}Salvar</Button></DialogFooter>
      </form></DialogContent>
    </Dialog>
  );
}

export function BarberDialog({ barber, trigger }: { barber?: Barber; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", specialty: "", phone: "", active: true, photo_url: null as string | null });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoZoom, setPhotoZoom] = useState(1);
  const [photoX, setPhotoX] = useState(50);
  const [photoY, setPhotoY] = useState(50);
  const [photoPreview, setPhotoPreview] = useState<string | null>(barber?.photo_url ?? null);
  const gesturePointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ distance: number; zoom: number } | null>(null);
  function handlePhotoPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const points = gesturePointers.current;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size === 2) {
      const [first, second] = Array.from(points.values());
      pinchStart.current = { distance: Math.hypot(second!.x - first!.x, second!.y - first!.y), zoom: photoZoom };
    }
  }
  function handlePhotoPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const points = gesturePointers.current;
    const previous = points.get(event.pointerId);
    if (!previous) return;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size >= 2 && pinchStart.current) {
      const [first, second] = Array.from(points.values());
      const distance = Math.hypot(second!.x - first!.x, second!.y - first!.y);
      setPhotoZoom(Math.min(3, Math.max(1, pinchStart.current.zoom * distance / Math.max(1, pinchStart.current.distance))));
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    setPhotoX((value) => Math.min(100, Math.max(0, value - dx / bounds.width * 100)));
    setPhotoY((value) => Math.min(100, Math.max(0, value - dy / bounds.height * 100)));
  }
  function handlePhotoPointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    gesturePointers.current.delete(event.pointerId);
    pinchStart.current = null;
  }
  const save = useServerFn(saveBarber); const invalidate = useInvalidate();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!photoFile) { setPhotoPreview(f.photo_url); return; }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile, f.photo_url]);
  const m = useMutation({
    mutationFn: async ({ data, file }: { data: typeof f & { id?: string }; file: File | null }) => {
      const catalog = queryClient.getQueryData<Catalog>(catalogQuery.queryKey);
      if (!catalog?.shopId) throw new Error("Não foi possível identificar sua barbearia.");
      const saved = await save({ data });
      if (!file) return saved;
      const croppedFile = await createCircularCrop(file, photoZoom, photoX, photoY);
      const extension = "jpg";
      const path = `${catalog.shopId}/${saved.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from("barber-photos").upload(path, croppedFile, { contentType: croppedFile.type, upsert: false });
      if (uploadError) throw new Error("Não foi possível enviar a foto. Tente novamente.");
      const { data: publicData } = supabase.storage.from("barber-photos").getPublicUrl(path);
      const updated = await save({ data: { ...data, id: saved.id, photo_url: publicData.publicUrl } });
      const oldPath = barber?.photo_url?.split("/barber-photos/")[1];
      if (oldPath) {
        await supabase.storage.from("barber-photos").remove([decodeURIComponent(oldPath)]);
      }
      return updated;
    },
    onSuccess: async () => { await invalidate(); toast.success(barber ? "Barbeiro atualizado." : "Barbeiro cadastrado."); setOpen(false); setPhotoFile(null); },
    onError: (e) => toast.error(message(e)),
  });
  function reset() {
    setF({ name: barber?.name ?? "", specialty: barber?.specialty ?? "", phone: barber?.phone ?? "", active: barber?.active ?? true, photo_url: barber?.photo_url ?? null });
    setPhotoFile(null);
    setPhotoZoom(1); setPhotoX(50); setPhotoY(50);
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) { toast.error("Informe o nome do barbeiro."); return; }
    if (photoFile && (!["image/jpeg", "image/png", "image/webp"].includes(photoFile.type) || photoFile.size > 5 * 1024 * 1024)) {
      toast.error("Escolha uma imagem JPG, PNG ou WebP de até 5 MB."); return;
    }
    m.mutate({ data: { ...(barber ? { id: barber.id } : {}), ...f }, file: photoFile });
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) reset(); setOpen(o); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto"><form onSubmit={submit} className="space-y-4">
        <DialogHeader><DialogTitle>{barber ? "Editar barbeiro" : "Novo barbeiro"}</DialogTitle><DialogDescription>Cadastre os dados e a foto que aparecerá na página pública.</DialogDescription></DialogHeader>
        <div className="space-y-3 rounded-xl border p-3">
          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <div className="flex w-full flex-col items-center gap-2 sm:w-auto">
              <div
                className="relative h-48 w-48 touch-none select-none overflow-hidden rounded-full border-2 border-primary/20 bg-muted text-muted-foreground cursor-grab active:cursor-grabbing"
                onPointerDown={handlePhotoPointerDown}
                onPointerMove={handlePhotoPointerMove}
                onPointerUp={handlePhotoPointerEnd}
                onPointerCancel={handlePhotoPointerEnd}
                onLostPointerCapture={handlePhotoPointerEnd}
                aria-label="Ajuste a foto arrastando com um dedo ou usando dois dedos para zoom"
              >
                {photoPreview ? <img src={photoPreview} alt="Prévia circular da foto do barbeiro" draggable={false} className="h-full w-full object-cover pointer-events-none" style={{ objectPosition: `${photoX}% ${photoY}%`, transform: `scale(${photoZoom})` }} /> : <Camera className="absolute inset-0 m-auto h-8 w-8" />}
              </div>
              {photoFile && <p className="text-center text-xs text-muted-foreground">Arraste para posicionar · Abra ou feche dois dedos para ajustar o zoom</p>}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <Label htmlFor="barber-photo">Foto do profissional</Label>
              <Input id="barber-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)) {
                  toast.error("Escolha JPG, PNG ou WebP de até 5 MB."); e.target.value = ""; return;
                }
                setPhotoFile(file); setPhotoZoom(1); setPhotoX(50); setPhotoY(50);
              }} />
              <p className="text-xs text-muted-foreground">JPG, PNG ou WebP · máximo 5 MB. A foto será salva em formato quadrado e exibida em círculo.</p>
            </div>
          </div>
          {photoFile && <div className="flex flex-wrap items-center justify-center gap-3 rounded-lg bg-muted/40 p-3">
            <span className="text-xs text-muted-foreground">Zoom: {photoZoom.toFixed(1)}×</span>
            <Button type="button" size="sm" variant="outline" onClick={() => { setPhotoZoom(1); setPhotoX(50); setPhotoY(50); }}>Restaurar enquadramento</Button>
          </div>}
        </div>
        <Field label="Nome"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Especialidade"><Input value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })} /></Field>
        <Field label="Telefone"><Input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <label className="flex items-center justify-between rounded-lg border p-3 text-sm">Disponível para agendamento<Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} /></label>
        <DialogFooter><Button type="submit" disabled={m.isPending}>{m.isPending && <Loader2 className="animate-spin" />}Salvar</Button></DialogFooter>
      </form></DialogContent>
    </Dialog>
  );
}

export function BarberAgendaLink({ barber }: { barber: Barber }) {
 const rotate=useServerFn(rotateBarberAgendaToken); const invalidate=useInvalidate(); const m=useMutation({mutationFn:rotate,onSuccess:async()=>{await invalidate();toast.success("Link renovado; o anterior foi desativado.");},onError:e=>toast.error(message(e))});
 const url=typeof window!=="undefined"?`${window.location.origin}/agenda/${barber.agenda_token}`:"";
 return <div className="mt-4 space-y-2 border-t pt-4"><p className="text-xs font-semibold uppercase text-muted-foreground">Link exclusivo da agenda</p><p className="break-all rounded-md bg-muted p-2 text-xs">{url}</p><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(url);toast.success("Link copiado.");}catch{toast.error("Não foi possível copiar.");}}}><Copy className="h-3.5 w-3.5"/> Copiar link</Button><Button type="button" size="sm" variant="outline" disabled={m.isPending} onClick={()=>m.mutate({data:{id:barber.id}})}><RefreshCw className="h-3.5 w-3.5"/> Renovar link</Button></div><p className="text-xs text-muted-foreground">Acesso somente para consulta. Renovar invalida o link anterior.</p></div>;
}

export function DeleteButton({ id, kind, name }: { id: string; kind: "services" | "barbers"; name: string }) {
  const del = useServerFn(deleteCatalogItem); const invalidate = useInvalidate();
  const m = useMutation({ mutationFn: del, onSuccess: async () => { await invalidate(); toast.success("Cadastro excluído."); }, onError: (e) => toast.error(message(e)) });
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button aria-label={`Excluir ${name}`} size="icon" variant="ghost" disabled={m.isPending}><Trash2 className="h-4 w-4" /></Button></AlertDialogTrigger>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Excluir {name}?</AlertDialogTitle><AlertDialogDescription>Esta ação não pode ser desfeita. Agendamentos antigos são mantidos.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={() => m.mutate({ data: { id, kind } })}>Excluir</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  );
}