import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  verify: vi.fn(),
  tickets: vi.fn(),
  messages: vi.fn(),
  reply: vi.fn(),
  status: vi.fn(),
}));
vi.mock("@/lib/admin-middleware", () => ({ verifyPlatformAdminAccess: api.verify }));
vi.mock("@/lib/admin-support.functions", () => ({
  getPlatformSupportTickets: api.tickets,
  getPlatformSupportMessages: api.messages,
  replyToPlatformSupportTicket: api.reply,
  setPlatformSupportTicketStatus: api.status,
}));

import { Route as AdminRoute } from "@/routes/admin";
import { Route as SupportRoute } from "@/routes/admin.suporte";

const ticketId = "50000000-0000-4000-8000-000000000001";
const ticket = {
  id: ticketId,
  subject: "Não consigo configurar a agenda",
  requester_type: "shop_owner",
  category: "technical_issue",
  description: "Preciso verificar os horários disponíveis.",
  status: "open",
  created_at: "2026-12-02T12:00:00Z",
};

async function openSupport() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRouteWithContext<{ queryClient: QueryClient }>()({
    component: () => {
      const { queryClient: routeQueryClient } = root.useRouteContext();
      return (
        <QueryClientProvider client={routeQueryClient}>
          <Outlet />
        </QueryClientProvider>
      );
    },
  });

  // Reuse the real file-route options so path and guard behavior match the app.
  const admin = createRoute({
    ...AdminRoute.options,
    ssr: false,
    getParentRoute: () => root,
  });
  const support = createRoute({
    ...SupportRoute.options,
    ssr: false,
    getParentRoute: () => admin,
  });
  const router = createRouter({
    routeTree: root.addChildren([admin.addChildren([support])]),
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: ["/admin/suporte"] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  return router;
}

describe("Administrative support navigation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.verify.mockResolvedValue({ authorized: true, adminUserId: "admin" });
    api.tickets.mockResolvedValue([ticket]);
    api.messages.mockResolvedValue([]);
    api.reply.mockResolvedValue({ id: "reply" });
    api.status.mockResolvedValue({ ...ticket, status: "in_progress" });
  });
  afterEach(cleanup);

  it("loads support data at /admin/suporte after the shared administrative guard", async () => {
    const router = await openSupport();
    await waitFor(() => expect(api.tickets).toHaveBeenCalledWith({ data: { status: "all" } }));
    expect(api.verify).toHaveBeenCalledTimes(1);
    expect(api.verify.mock.invocationCallOrder[0]).toBeLessThan(
      api.tickets.mock.invocationCallOrder[0] ?? 0,
    );
    expect(router.state.location.pathname).toBe("/admin/suporte");
  });

  it("does not load administrative tickets when the shared guard rejects access", async () => {
    api.verify.mockRejectedValue(new Error("Acesso restrito ao administrador da plataforma."));
    const router = await openSupport();
    expect(router.state.matches.some((match) => match.status === "error")).toBe(true);
    expect(api.tickets).not.toHaveBeenCalled();
  });

  it("opens history, sends a reply and updates the selected ticket status", async () => {
    await openSupport();
    fireEvent.click(await screen.findByRole("button", { name: /Não consigo configurar a agenda/ }));
    await waitFor(() => expect(api.messages).toHaveBeenCalledWith({ data: { ticketId } }));
    fireEvent.change(screen.getByLabelText("Responder ao solicitante"), {
      target: { value: "Vamos verificar sua agenda." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar resposta" }));
    await waitFor(() =>
      expect(api.reply).toHaveBeenCalledWith({
        data: { ticketId, body: "Vamos verificar sua agenda." },
      }),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Status do chamado" }), {
      target: { value: "in_progress" },
    });
    await waitFor(() =>
      expect(api.status).toHaveBeenCalledWith({ data: { ticketId, status: "in_progress" } }),
    );
  });
});
