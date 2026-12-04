import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { isPlatformAdminEmail } from "@/lib/platform-admin-access";

const bucketName = "support-attachments";
const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

type SupportAttachment = {
  id: string;
  object_path: string;
  file_name: string;
  mime_type: string;
};

type AttachmentResult = {
  data: SupportAttachment | null;
  error: { code?: string | null } | null;
};

type HandlerDependencies = {
  createUserClient?: (accessToken: string) => SupabaseClient<Database>;
  getAdminClient?: () => Promise<SupabaseClient<Database>>;
};

function isNewSupabaseApiKey(value: string) {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (isNewSupabaseApiKey(supabaseKey) && headers.get("Authorization") === `Bearer ${supabaseKey}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

function createDefaultUserClient(accessToken: string) {
  const supabaseUrl = process.env["SUPABASE_URL"];
  const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!supabaseUrl || !publishableKey) throw new Error("Supabase server configuration is unavailable.");

  return createClient<Database>(supabaseUrl, publishableKey, {
    global: {
      fetch: createSupabaseFetch(publishableKey),
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

async function findAttachment(client: SupabaseClient<Database>, attachmentId: string): Promise<AttachmentResult> {
  // Support tables are not yet represented by the generated database types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supportDb = client as any;
  return supportDb
    .from("support_attachments")
    .select("id, object_path, file_name, mime_type")
    .eq("id", attachmentId)
    .maybeSingle();
}

function errorResponse(status: 401 | 404 | 500) {
  return new Response(status === 401 ? "Não autorizado." : "Imagem indisponível.", {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Content-Type": "text/plain; charset=utf-8",
      "Vary": "Authorization",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function handleSupportAttachmentRequest(
  request: Request,
  attachmentId: string,
  dependencies: HandlerDependencies = {},
) {
  if (!z.string().uuid().safeParse(attachmentId).success) return errorResponse(404);

  const authorization = request.headers.get("authorization");
  const accessToken = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!accessToken) return errorResponse(401);

  let userClient: SupabaseClient<Database>;
  try {
    userClient = (dependencies.createUserClient ?? createDefaultUserClient)(accessToken);
  } catch {
    return errorResponse(500);
  }

  const { data: identity, error: identityError } = await userClient.auth.getUser(accessToken);
  if (identityError || !identity.user) return errorResponse(401);

  let downloadClient = userClient;
  let result = await findAttachment(userClient, attachmentId);
  if (result.error) {
    console.error("[Support attachment] Owner lookup failed:", result.error.code ?? "UNKNOWN");
    return errorResponse(500);
  }

  // Administrators receive a fresh identity and allowlist check on every file request.
  // The privileged client is loaded only after that check and only if owner RLS found no row.
  if (!result.data && identity.user.email_confirmed_at && isPlatformAdminEmail(identity.user.email)) {
    try {
      const getAdminClient = dependencies.getAdminClient ?? (async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        return supabaseAdmin;
      });
      downloadClient = await getAdminClient();
      result = await findAttachment(downloadClient, attachmentId);
    } catch {
      return errorResponse(500);
    }
    if (result.error) {
      console.error("[Support attachment] Admin lookup failed:", result.error.code ?? "UNKNOWN");
      return errorResponse(500);
    }
  }

  const attachment = result.data;
  if (!attachment || !allowedMimeTypes.has(attachment.mime_type)) return errorResponse(404);

  const { data: file, error: downloadError } = await downloadClient.storage
    .from(bucketName)
    .download(attachment.object_path);
  if (downloadError || !file || !allowedMimeTypes.has(file.type)) return errorResponse(404);

  return new Response(file, {
    status: 200,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(attachment.file_name)}`,
      "Content-Length": String(file.size),
      "Content-Type": attachment.mime_type,
      "Content-Security-Policy": "default-src 'none'",
      "Vary": "Authorization",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
