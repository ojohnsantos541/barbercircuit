import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import type { User } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(),
  getUser: vi.fn(),
}));
const shopQuery = vi.hoisted(() => ({
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}));
const navigate = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth,
    from: vi.fn(() => shopQuery),
  },
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ ...options }),
  useNavigate: () => navigate,
  Link: ({ to, children }: PropsWithChildren<{ to: string }>) => <a href={to}>{children}</a>,
}));

import { startOwnerGoogleSignIn } from "@/lib/owner-google-auth";
import { OwnerGoogleCallback } from "@/routes/auth_.owner-google";

function googleUser(email = "dono@example.com"): User {
  return {
    id: "google-owner",
    email,
    app_metadata: { provider: "google" },
    user_metadata: { full_name: "Proprietário Google" },
    aud: "authenticated",
    created_at: "2026-12-03T00:00:00Z",
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/auth/owner-google");
  auth.signInWithOAuth.mockResolvedValue({ data: {}, error: null });
  shopQuery.select.mockReturnValue(shopQuery);
  shopQuery.eq.mockReturnValue(shopQuery);
  shopQuery.maybeSingle.mockResolvedValue({ data: null, error: null });
});
afterEach(cleanup);

describe("Owner Google access", () => {
  it("uses a separate same-origin callback from the customer flow", async () => {
    await startOwnerGoogleSignIn();
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/owner-google` },
    });
  });

  it("sends a new authenticated user to shop onboarding without creating a shop", async () => {
    auth.getUser.mockResolvedValue({ data: { user: googleUser() }, error: null });
    render(<OwnerGoogleCallback />);
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: "/painel/configuracoes",
        replace: true,
      }),
    );
    expect(shopQuery.eq).toHaveBeenCalledWith("owner_user_id", "google-owner");
  });

  it("sends an existing shop owner to the dashboard", async () => {
    auth.getUser.mockResolvedValue({ data: { user: googleUser() }, error: null });
    shopQuery.maybeSingle.mockResolvedValue({ data: { id: "shop-1" }, error: null });
    render(<OwnerGoogleCallback />);
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({ to: "/painel", replace: true }),
    );
  });

  it("routes the configured platform administrator to the admin area", async () => {
    auth.getUser.mockResolvedValue({
      data: { user: googleUser("barbercircuit@gmail.com") },
      error: null,
    });
    render(<OwnerGoogleCallback />);
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({ to: "/admin", replace: true }),
    );
    expect(shopQuery.select).not.toHaveBeenCalled();
  });

  it("does not reuse an existing session when Google consent was cancelled", async () => {
    window.history.replaceState(null, "", "/auth/owner-google#error=access_denied");
    render(<OwnerGoogleCallback />);
    await screen.findByRole("alert");
    expect(auth.getUser).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("does not continue when the shop ownership lookup fails", async () => {
    auth.getUser.mockResolvedValue({ data: { user: googleUser() }, error: null });
    shopQuery.maybeSingle.mockResolvedValue({ data: null, error: new Error("lookup failed") });
    render(<OwnerGoogleCallback />);
    await screen.findByRole("alert");
    expect(navigate).not.toHaveBeenCalled();
  });
});
