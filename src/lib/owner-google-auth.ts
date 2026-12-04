import { supabase } from "@/integrations/supabase/client";

export async function startOwnerGoogleSignIn() {
  const callback = new URL("/auth/owner-google", window.location.origin);
  const isEmbedded = window.self !== window.top;

  // Google blocks some embedded user agents. Open a top-level tab synchronously
  // from the user's click, then send that tab to Supabase's OAuth URL.
  const authWindow = isEmbedded ? window.open("about:blank", "_blank") : null;

  if (isEmbedded && !authWindow) {
    throw new Error("O navegador bloqueou a abertura da janela de autenticação.");
  }

  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: callback.href,
        ...(isEmbedded ? { skipBrowserRedirect: true } : {}),
      },
    });

    if (error) throw error;

    if (isEmbedded) {
      if (!data.url || !authWindow) {
        throw new Error("Não foi possível abrir a autenticação do Google.");
      }

      authWindow.location.replace(data.url);
    }
  } catch (error) {
    authWindow?.close();
    throw error;
  }
}
