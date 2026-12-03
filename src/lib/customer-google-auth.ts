import { supabase } from "@/integrations/supabase/client";

// Only customer destinations are carried across the external provider redirect.
export function customerOAuthDestination(value: unknown): string {
  if (typeof value !== "string" || /[\\\s%?#]/.test(value)) return "/minha-conta";
  if (value === "/minha-conta" || /^\/b\/[a-zA-Z0-9_-]+$/.test(value)) return value;
  return "/minha-conta";
}

export async function startCustomerGoogleSignIn(destination: string) {
  const callback = new URL("/auth/google", window.location.origin);
  callback.searchParams.set("redirect", customerOAuthDestination(destination));
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.href },
  });
  if (error) throw error;
}
