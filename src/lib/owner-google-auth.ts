import { supabase } from "@/integrations/supabase/client";

export async function startOwnerGoogleSignIn() {
  const callback = new URL("/auth/owner-google", window.location.origin);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.href },
  });
  if (error) throw error;
}
