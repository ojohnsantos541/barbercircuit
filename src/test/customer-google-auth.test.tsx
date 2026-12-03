import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import type { User } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
}));
const navigate = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => ({ redirect: "/b/barbearia-teste" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ ...options, useSearch: () => search }),
  useNavigate: () => navigate,
  Link: ({ to, children }: PropsWithChildren<{ to: string }>) => <a href={to}>{children}</a>,
}));

import { customerOAuthDestination } from "@/lib/customer-google-auth";
import { CustomerAccountAccess } from "@/components/customer/CustomerAccountAccess";
import { CustomerGoogleCallback } from "@/routes/auth_.google";

function googleUser(metadata: Record<string, unknown>): User {
  return {
    id: "google-customer",
    app_metadata: { provider: "google" },
    user_metadata: metadata,
    aud: "authenticated",
    created_at: "2026-12-03T00:00:00Z",
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/auth/google");
  auth.signInWithOAuth.mockResolvedValue({ data: {}, error: null });
});
afterEach(cleanup);

describe("Customer Google access", () => {
  it("keeps the barbershop destination on a same-origin public OAuth callback", async () => {
    render(
      <CustomerAccountAccess
        user={null}
        customerName=""
        setCustomerName={vi.fn()}
        customerPhone=""
        setCustomerPhone={vi.fn()}
        onAuthenticated={vi.fn()}
        onSignOut={vi.fn()}
        googleDestination="/b/barbearia-teste"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Continuar com o Google" }));
    await waitFor(() =>
      expect(auth.signInWithOAuth).toHaveBeenCalledWith({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/google?redirect=%2Fb%2Fbarbearia-teste`,
        },
      }),
    );
  });

  it("rejects external, encoded and owner destinations", () => {
    for (const value of [
      "https://example.com",
      "//example.com",
      "/\\example.com",
      "/b/%2e%2e",
      "/painel",
      "/b/x?redirect=https://example.com",
    ]) {
      expect(customerOAuthDestination(value)).toBe("/minha-conta");
    }
    expect(customerOAuthDestination("/b/barbearia-teste")).toBe("/b/barbearia-teste");
    expect(customerOAuthDestination("/minha-conta")).toBe("/minha-conta");
  });

  it("only returns a confirmed session with completed contact to the barbershop", async () => {
    auth.getUser.mockResolvedValue({
      data: { user: googleUser({ full_name: "Cliente Google", whatsapp: "+5511999999999" }) },
      error: null,
    });
    render(<CustomerGoogleCallback />);
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({ to: "/b/barbearia-teste", replace: true }),
    );
  });

  it("requires a valid WhatsApp and persists it before continuing", async () => {
    const user = googleUser({ full_name: "Cliente Google" });
    auth.getUser.mockResolvedValue({ data: { user }, error: null });
    auth.updateUser.mockResolvedValue({
      data: { user: googleUser({ full_name: "Cliente Google", whatsapp: "+5511999999999" }) },
      error: null,
    });
    render(<CustomerGoogleCallback />);
    const phone = await screen.findByLabelText("WhatsApp com DDD");
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.change(phone, { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar WhatsApp e continuar" }));
    expect(auth.updateUser).not.toHaveBeenCalled();
    fireEvent.change(phone, { target: { value: "(11) 99999-9999" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar WhatsApp e continuar" }));
    await waitFor(() =>
      expect(auth.updateUser).toHaveBeenCalledWith({
        data: { whatsapp: "+5511999999999", full_name: "Cliente Google" },
      }),
    );
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({ to: "/b/barbearia-teste", replace: true }),
    );
  });

  it("does not continue when saving the contact fails", async () => {
    auth.getUser.mockResolvedValue({
      data: { user: googleUser({ full_name: "Cliente Google" }) },
      error: null,
    });
    auth.updateUser.mockResolvedValue({ data: { user: null }, error: new Error("failed") });
    render(<CustomerGoogleCallback />);
    fireEvent.change(await screen.findByLabelText("WhatsApp com DDD"), {
      target: { value: "11999999999" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar WhatsApp e continuar" }));
    await screen.findByRole("alert");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("does not navigate on a failed or expired Google return", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error("expired") });
    render(<CustomerGoogleCallback />);
    await screen.findByRole("alert");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("does not reuse an existing session after cancelled Google consent", async () => {
    window.history.replaceState(null, "", "/auth/google#error=access_denied");
    render(<CustomerGoogleCallback />);
    await screen.findByRole("alert");
    expect(auth.getUser).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});
