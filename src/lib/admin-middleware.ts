import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// This allowlist is evaluated only on the server. It is not an authorization
// check in the browser and must also protect every future admin data function.
const PLATFORM_ADMIN_EMAIL = "barbercircuit@gmail.com";

function denyPlatformAdminAccess(reason: string): never {
  // Log only a fixed reason code. Never log tokens, cookies, email addresses,
  // user IDs, or raw Auth error messages.
  console.warn("[Platform admin] Access denied:", reason);
  throw new Error("Acesso restrito ao administrador da plataforma.");
}

export const requirePlatformAdmin = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    // requireSupabaseAuth already validates the bearer token with getClaims.
    // Pass that same request token explicitly to getUser: this server client
    // has persistSession disabled and therefore has no stored session to read.
    const authHeader = getRequest()?.headers.get("authorization");
    const accessToken = authHeader?.startsWith("Bearer ")
      ? authHeader.slice("Bearer ".length)
      : null;

    if (!accessToken) {
      return denyPlatformAdminAccess("MISSING_BEARER_TOKEN");
    }

    // Re-fetch the authenticated user from Supabase so authorization is based
    // on the verified user record, not client-provided profile metadata.
    let data: Awaited<ReturnType<typeof context.supabase.auth.getUser>>["data"];
    let error: Awaited<ReturnType<typeof context.supabase.auth.getUser>>["error"];

    try {
      ({ data, error } = await context.supabase.auth.getUser(accessToken));
    } catch (cause) {
      const errorName =
        cause instanceof Error ? cause.name : "UnknownError";
      console.warn("[Platform admin] getUser request failed:", errorName);
      return denyPlatformAdminAccess("GET_USER_REQUEST_FAILED");
    }

    if (error) {
      // The Auth error code is safe to log; its message may contain details
      // that should not be exposed in logs or returned to the browser.
      console.warn(
        "[Platform admin] getUser returned an Auth error:",
        error.code ?? "UNKNOWN_AUTH_ERROR",
      );
      return denyPlatformAdminAccess("GET_USER_AUTH_ERROR");
    }

    if (!data.user) {
      return denyPlatformAdminAccess("USER_NOT_FOUND");
    }

    if (data.user.id !== context.userId) {
      return denyPlatformAdminAccess("USER_ID_MISMATCH");
    }

    if (!data.user.email_confirmed_at) {
      return denyPlatformAdminAccess("EMAIL_NOT_CONFIRMED");
    }

    const email = data.user.email?.trim().toLowerCase();
    if (email !== PLATFORM_ADMIN_EMAIL) {
      return denyPlatformAdminAccess("EMAIL_NOT_ALLOWLISTED");
    }

    return next({ context: { adminUserId: data.user.id } });
  });

// Route loaders can call this to decide whether to render the private admin area.
// All future admin reads and writes must also use requirePlatformAdmin directly.
export const verifyPlatformAdminAccess = createServerFn({ method: "POST" })
  .middleware([requirePlatformAdmin])
  .handler(async ({ context }) => ({
    authorized: true as const,
    adminUserId: context.adminUserId,
  }));
