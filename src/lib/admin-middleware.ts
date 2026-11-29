import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// This allowlist is evaluated only on the server. It is not an authorization
// check in the browser and must also protect every future admin data function.
const PLATFORM_ADMIN_EMAIL = "barbercircuit@gmail.com";

export const requirePlatformAdmin = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    // Re-fetch the authenticated user from Supabase so authorization is based
    // on the verified user record, not client-provided profile metadata.
    const { data, error } = await context.supabase.auth.getUser();
    const email = data.user?.email?.trim().toLowerCase();

    if (
      error ||
      !data.user ||
      data.user.id !== context.userId ||
      !data.user.email_confirmed_at ||
      email !== PLATFORM_ADMIN_EMAIL
    ) {
      throw new Error("Acesso restrito ao administrador da plataforma.");
    }

    return next({ context: { adminUserId: data.user.id } });
  });

// Route loaders can call this to decide whether to render the private admin area.
// All future admin reads and writes must also use requirePlatformAdmin directly.
export const verifyPlatformAdminAccess = createServerFn({ method: "GET" })
  .middleware([requirePlatformAdmin])
  .handler(async ({ context }) => ({
    authorized: true as const,
    adminUserId: context.adminUserId,
  }));
