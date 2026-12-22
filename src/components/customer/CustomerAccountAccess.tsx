import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Mail, Phone, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { GoogleSignInButton } from "@/components/customer/GoogleSignInButton";
import { startCustomerGoogleSignIn } from "@/lib/customer-google-auth";

type Props = {
  user: User | null;
  onAuthenticated: (user: User, fullName: string) => void;
  onSignOut: () => void;
  customerName: string;
  setCustomerName: (name: string) => void;
  customerPhone: string;
  setCustomerPhone: (phone: string) => void;
  googleDestination?: string;
};

function normalizeWhatsApp(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `+55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55"))
    return `+${digits}`;
  return "";
}

function getWhatsApp(user: User | null) {
  return typeof user?.user_metadata?.["whatsapp"] === "string"
    ? user.user_metadata["whatsapp"]
    : "";
}

export function CustomerAccountAccess({
  user,
  onAuthenticated,
  onSignOut,
  customerName,
  setCustomerName,
  customerPhone,
  setCustomerPhone,
  googleDestination = "/minha-conta",
}: Props) {
  const [mode, setMode] = useState<"entrar" | "criar">("criar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [savingPhone, setSavingPhone] = useState(false);
  const [editingWhatsApp, setEditingWhatsApp] = useState(false);
  const [pendingPhoneUser, setPendingPhoneUser] = useState<User | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [recoverySent, setRecoverySent] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const savedPhone = getWhatsApp(user);
    if (savedPhone && !customerPhone) setCustomerPhone(savedPhone);
  }, [user, customerPhone, setCustomerPhone]);

  async function saveWhatsApp(targetUser: User) {
    setError("");
    if (customerName.trim().length < 2) {
      setError("Informe seu nome completo.");
      return;
    }
    const normalizedPhone = normalizeWhatsApp(customerPhone);
    if (!normalizedPhone) {
      setError("Informe um WhatsApp válido com DDD. Ex.: (11) 99999-9999.");
      return;
    }

    setSavingPhone(true);
    try {
      const { data, error: updateError } = await supabase.auth.updateUser({
        data: { whatsapp: normalizedPhone, full_name: customerName.trim() },
      });
      if (updateError) throw updateError;
      setCustomerPhone(normalizedPhone);
      setEditingWhatsApp(false);
      if (pendingPhoneUser || !editingWhatsApp) {
        const metadataName =
          typeof targetUser.user_metadata?.["full_name"] === "string"
            ? targetUser.user_metadata["full_name"]
            : "";
        const name = customerName.trim() || metadataName;
        if (name) setCustomerName(name);
        onAuthenticated(data.user ?? targetUser, name);
        setPendingPhoneUser(null);
      }
    } catch {
      setError("Não foi possível salvar seu WhatsApp. Tente novamente.");
    } finally {
      setSavingPhone(false);
    }
  }

  async function continueWithGoogle() {
    setError("");
    setLoading(true);
    try {
      await startCustomerGoogleSignIn(googleDestination);
    } catch {
      setError("Não foi possível entrar com o Google. Tente novamente ou use e-mail e senha.");
    } finally {
      setLoading(false);
    }
  }

  async function requestPasswordRecovery() {
    setError("");
    setRecoverySent(false);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Informe seu e-mail para receber o link de recuperação.");
      return;
    }
    setLoading(true);
    try {
      const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        {
          redirectTo: `${window.location.origin}/reset-password?redirect=/minha-conta`,
        },
      );
      if (recoveryError) throw recoveryError;
      setRecoverySent(true);
    } catch {
      setError(
        "Não foi possível enviar o link de recuperação. Confira o e-mail e tente novamente.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Informe um e-mail válido.");
      return;
    }
    if (password.length < 6) {
      setError("A senha deve ter pelo menos 6 caracteres.");
      return;
    }
    if (mode === "criar" && customerName.trim().length < 2) {
      setError("Informe seu nome completo.");
      return;
    }
    const normalizedPhone = mode === "criar" ? normalizeWhatsApp(customerPhone) : "";
    if (mode === "criar" && !normalizedPhone) {
      setError("Informe um WhatsApp válido com DDD. Ex.: (11) 99999-9999.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "criar") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            emailRedirectTo: window.location.href,
            data: {
              full_name: customerName.trim(),
              whatsapp: normalizedPhone,
            },
          },
        });
        if (signUpError) throw signUpError;
        // Supabase returns an empty identities array when email signup is attempted
        // for an address that already belongs to an account (with email confirmations enabled).
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setMode("entrar");
          setPassword("");
          setError(
            "Este e-mail já possui uma conta no BarberCircuit. Entre com sua senha ou use “Esqueci minha senha” para redefini-la.",
          );
          return;
        }
        setCustomerPhone(normalizedPhone);
        if (data.session && data.user) {
          onAuthenticated(data.user, customerName.trim());
        } else {
          setConfirmationSent(true);
        }
      } else {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (signInError) throw signInError;
        if (data.user) {
          const metadataName =
            typeof data.user.user_metadata?.["full_name"] === "string"
              ? data.user.user_metadata["full_name"]
              : "";
          const name = customerName.trim() || metadataName;
          const savedPhone = getWhatsApp(data.user);
          if (name) setCustomerName(name);
          if (savedPhone) {
            setCustomerPhone(savedPhone);
            onAuthenticated(data.user, name);
          } else {
            setPendingPhoneUser(data.user);
          }
        }
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      const normalized = message.toLowerCase();
      if (normalized.includes("invalid login") || normalized.includes("invalid_credentials")) {
        setError("E-mail ou senha incorretos.");
      } else if (
        normalized.includes("already registered") ||
        normalized.includes("user_already_exists")
      ) {
        setMode("entrar");
        setPassword("");
        setError(
          "Este e-mail já possui uma conta no BarberCircuit. Entre com sua senha ou use “Esqueci minha senha” para redefini-la.",
        );
      } else if (
        normalized.includes("email not confirmed") ||
        normalized.includes("email_not_confirmed")
      ) {
        setError("Confirme seu e-mail antes de entrar. Confira sua caixa de entrada e também o Spam ou Lixo eletrônico.");
      } else if (
        normalized.includes("rate limit") ||
        normalized.includes("over_email_send_rate_limit")
      ) {
        setError(
          "O limite de envio de e-mails foi atingido. Aguarde alguns minutos e tente novamente.",
        );
      } else {
        setError("Não foi possível acessar sua conta. Confira os dados e tente novamente.");
      }
    } finally {
      setLoading(false);
    }
  }

  const phoneCompletionUser =
    pendingPhoneUser ??
    (user && (!normalizeWhatsApp(getWhatsApp(user)) || customerName.trim().length < 2)
      ? user
      : null);
  if (phoneCompletionUser) {
    return (
      <section className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <div className="flex items-center gap-2 font-medium">
          <Phone className="h-5 w-5 text-primary" /> Complete seu cadastro
        </div>
        <p className="text-sm text-muted-foreground">
          Informe seu WhatsApp para concluir o cadastro e usar o mesmo contato nos agendamentos.
        </p>
        {customerName.trim().length < 2 && (
          <div className="space-y-1.5">
            <Label htmlFor="customer-account-name-completion">Nome completo</Label>
            <Input
              id="customer-account-name-completion"
              autoComplete="name"
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="customer-account-whatsapp-completion">WhatsApp com DDD</Label>
          <Input
            id="customer-account-whatsapp-completion"
            type="tel"
            autoComplete="tel"
            value={customerPhone}
            onChange={(event) => setCustomerPhone(event.target.value)}
            placeholder="(11) 99999-9999"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          type="button"
          className="w-full"
          onClick={() => void saveWhatsApp(phoneCompletionUser)}
          disabled={savingPhone}
        >
          {savingPhone ? "Salvando..." : "Salvar WhatsApp e continuar"}
        </Button>
      </section>
    );
  }

  if (user) {
    return (
      <section className="rounded-xl border border-primary/30 bg-primary/5 p-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Conta conectada</p>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            {getWhatsApp(user) && !editingWhatsApp && (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <p className="text-sm text-muted-foreground">WhatsApp: {getWhatsApp(user)}</p>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={() => setEditingWhatsApp(true)}
                >
                  Alterar
                </Button>
              </div>
            )}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onSignOut}>
            Trocar conta
          </Button>
        </div>
        {editingWhatsApp && (
          <div className="mt-3 space-y-2">
            <Label htmlFor="customer-account-whatsapp-edit">Atualizar WhatsApp</Label>
            <Input
              id="customer-account-whatsapp-edit"
              type="tel"
              autoComplete="tel"
              value={customerPhone}
              onChange={(event) => setCustomerPhone(event.target.value)}
              placeholder="(11) 99999-9999"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void saveWhatsApp(user)}
                disabled={savingPhone}
              >
                {savingPhone ? "Salvando..." : "Salvar número"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setCustomerPhone(getWhatsApp(user));
                  setEditingWhatsApp(false);
                }}
                disabled={savingPhone}
              >
                Cancelar
              </Button>
            </div>
          </div>
        )}
        {!customerName.trim() && (
          <div className="mt-3 space-y-1.5">
            <Label htmlFor="customer-account-existing-name">Seu nome completo</Label>
            <Input
              id="customer-account-existing-name"
              autoComplete="name"
              required
              minLength={2}
              maxLength={100}
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              placeholder="Informe seu nome"
            />
          </div>
        )}
      </section>
    );
  }

  if (confirmationSent) {
    return (
      <section className="rounded-xl border p-4" role="status">
        <div className="flex items-center gap-2 font-medium">
          <Mail className="h-5 w-5 text-primary" /> Confirme seu e-mail
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Enviamos um link para {email}. Depois de confirmar, volte a esta página e escolha “Já
          tenho conta” para entrar e concluir o agendamento. Se não encontrar o e-mail na caixa de entrada, verifique também o Spam ou Lixo eletrônico.
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-3"
          onClick={() => {
            setConfirmationSent(false);
            setMode("entrar");
          }}
        >
          Já confirmei meu e-mail
        </Button>
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-xl border p-4">
      <div>
        <p className="font-semibold">Acesse sua conta para confirmar</p>
        <p className="text-sm text-muted-foreground">
          Sua conta BarberCircuit funciona em todas as barbearias.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant={mode === "criar" ? "default" : "outline"}
          onClick={() => {
            setMode("criar");
            setError("");
            setRecoverySent(false);
          }}
        >
          Criar conta
        </Button>
        <Button
          type="button"
          variant={mode === "entrar" ? "default" : "outline"}
          onClick={() => {
            setMode("entrar");
            setError("");
            setRecoverySent(false);
          }}
        >
          Já tenho conta
        </Button>
      </div>
      <GoogleSignInButton onClick={() => void continueWithGoogle()} disabled={loading} />
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        ou com e-mail
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="space-y-3">
        {mode === "criar" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="customer-account-name">Nome completo</Label>
              <div className="relative">
                <UserRound className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="customer-account-name"
                  autoComplete="name"
                  className="pl-9"
                  required
                  minLength={2}
                  maxLength={100}
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Seu nome"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="customer-account-whatsapp">WhatsApp com DDD</Label>
              <div className="relative">
                <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="customer-account-whatsapp"
                  type="tel"
                  autoComplete="tel"
                  className="pl-9"
                  required
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  placeholder="(11) 99999-9999"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Usaremos esse número para identificar seu contato nos agendamentos.
              </p>
            </div>
          </>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="customer-account-email">E-mail</Label>
          <Input
            id="customer-account-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="voce@email.com"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="customer-account-password">Senha</Label>
          <Input
            id="customer-account-password"
            type="password"
            autoComplete={mode === "criar" ? "new-password" : "current-password"}
            required
            minLength={6}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Mínimo de 6 caracteres"
          />
        </div>
        {mode === "entrar" && (
          <div className="space-y-2">
            {recoverySent ? (
              <p role="status" className="text-sm text-muted-foreground">
                Se este e-mail estiver cadastrado, você receberá um link para criar uma nova senha. Se não encontrar na caixa de entrada, confira também o Spam ou Lixo eletrônico.
              </p>
            ) : (
              <Button
                type="button"
                variant="link"
                className="h-auto p-0 text-sm"
                onClick={() => void requestPasswordRecovery()}
                disabled={loading}
              >
                Esqueci minha senha
              </Button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="button" className="w-full" onClick={submit} disabled={loading}>
          {loading
            ? "Aguarde..."
            : mode === "criar"
              ? "Criar conta e continuar"
              : "Entrar e continuar"}
        </Button>
      </div>
    </section>
  );
}
