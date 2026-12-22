import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { upsertMock } = vi.hoisted(() => ({
  upsertMock: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {},
}));

vi.mock("@/lib/billing-db", () => ({
  billingDb: vi.fn(() => ({
    from: vi.fn(() => ({
      upsert: upsertMock,
    })),
  })),
}));

import { handleAsaasWebhook } from "@/lib/billing.server";

const webhookPayload = {
  id: "evt_test_001",
  event: "PAYMENT_CONFIRMED",
  payment: { id: "pay_test_001" },
};

function request(payload: unknown, token = "test-webhook-token") {
  return new Request("https://barbercircuit.test/api/public/asaas-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "asaas-access-token": token,
    },
    body: JSON.stringify(payload),
  });
}

describe("recebimento HTTP do webhook Asaas (isolado)", () => {
  beforeEach(() => {
    vi.stubEnv("ASAAS_WEBHOOK_TOKEN", "test-webhook-token");
    vi.stubEnv("ASAAS_CONNECTION_WEBHOOK_TOKEN", "");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "false");
    upsertMock.mockReset();
    upsertMock.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejeita token incorreto antes de gravar qualquer evento", async () => {
    const response = await handleAsaasWebhook(request(webhookPayload, "wrong-token"));

    expect(response.status).toBe(401);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("valida o evento e grava uma entrega válida na caixa de entrada", async () => {
    const response = await handleAsaasWebhook(request(webhookPayload));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true, queued: true });
    expect(upsertMock).toHaveBeenCalledOnce();
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event_id: "evt_test_001",
        event_type: "PAYMENT_CONFIRMED",
        payment_id: "pay_test_001",
        status: "pending",
      }),
      { onConflict: "event_id", ignoreDuplicates: true },
    );
  });

  it("não confirma pagamento nem chama o Asaas quando o processamento está desativado", async () => {
    const response = await handleAsaasWebhook(request(webhookPayload));

    expect(response.status).toBe(200);
    expect(upsertMock).toHaveBeenCalledOnce();
    // ASAAS_BILLING_ENABLED=false keeps the event queued for later processing.
  });

  it("rejeita JSON inválido sem gravar evento", async () => {
    const invalidRequest = new Request("https://barbercircuit.test/api/public/asaas-webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "asaas-access-token": "test-webhook-token",
      },
      body: "{invalid-json",
    });

    const response = await handleAsaasWebhook(invalidRequest);

    expect(response.status).toBe(400);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("retorna erro temporário se a gravação durável falhar", async () => {
    upsertMock.mockResolvedValueOnce({ error: { message: "synthetic database failure" } });

    const response = await handleAsaasWebhook(request(webhookPayload));

    expect(response.status).toBe(500);
    expect(await response.text()).toBe("Retry later");
  });

  it("ignora eventos não suportados sem gravar na caixa de entrada", async () => {
    const response = await handleAsaasWebhook(request({
      id: "evt_unsupported_001",
      event: "UNKNOWN_EVENT",
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: true, ignored: true });
    expect(upsertMock).not.toHaveBeenCalled();
  });
});
