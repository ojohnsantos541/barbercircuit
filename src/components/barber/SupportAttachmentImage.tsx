import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

type SupportAttachmentImageProps = {
  attachmentId: string;
  fileName: string;
  className: string;
  imageClassName: string;
};

export function SupportAttachmentImage({
  attachmentId,
  fileName,
  className,
  imageClassName,
}: SupportAttachmentImageProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    async function loadImage() {
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session) throw new Error("Sessão ausente");

        const response = await fetch(`/api/support-attachments/${encodeURIComponent(attachmentId)}`, {
          cache: "no-store",
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        });
        if (!response.ok) throw new Error("Acesso à imagem negado");

        const blob = await response.blob();
        if (!allowedMimeTypes.has(blob.type)) throw new Error("Formato de imagem inválido");
        createdUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(createdUrl);
          return;
        }
        setObjectUrl(createdUrl);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    void loadImage();
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachmentId]);

  if (failed) {
    return (
      <span className={className} role="status">
        <span className="block px-2 py-3 text-center text-xs text-muted-foreground">
          Imagem indisponível
        </span>
      </span>
    );
  }

  if (!objectUrl) {
    return (
      <span className={className} aria-busy="true">
        <span className="block px-2 py-3 text-center text-xs text-muted-foreground">
          Carregando imagem...
        </span>
      </span>
    );
  }

  return (
    <a href={objectUrl} target="_blank" rel="noreferrer" className={className}>
      <img src={objectUrl} alt={fileName} className={imageClassName} />
      <span className="block truncate px-2 py-1 text-xs text-muted-foreground">{fileName}</span>
    </a>
  );
}
