import { afterEach, describe, expect, it, vi } from "vitest";
import { asaasRequest, assertAsaasEnvironment } from "@/lib/asaas.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("cliente Asaas", () => {
  it("usa explicitamente o endpoint de Produção quando configurado", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "production-secret");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "cus_test" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(asaasRequest("/customers?limit=1")).resolves.toEqual({ id: "cus_test" });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.asaas.com/v3/customers?limit=1",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ access_token: "production-secret" }),
        cache: "no-store",
        redirect: "error",
      }),
    );
  });

  it("não faz requisição quando o ambiente não está explicitamente configurado", async () => {
    vi.stubEnv("ASAAS_API_KEY", "configured-secret");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_ENVIRONMENT", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(asaasRequest("customers")).rejects.toThrow("ASAAS_ENVIRONMENT");
    expect(fetchMock).not.toHaveBeenCalled();
  });


  it("bloqueia operações em assinaturas de outro ambiente", () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");

    expect(() => assertAsaasEnvironment("sandbox")).toThrow("outro ambiente");
    expect(() => assertAsaasEnvironment("production")).not.toThrow();
  });

  it("mantém todas as chamadas ao Asaas bloqueadas por padrão", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_API_KEY", "production-secret");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(asaasRequest("customers")).rejects.toThrow("Cobranças Asaas estão desativadas");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("bloqueia leitura e escrita no Asaas antes de chamar a rede", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_API_KEY", "configured-secret");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "false");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(asaasRequest("customers")).rejects.toThrow("Cobranças Asaas estão desativadas");
    await expect(asaasRequest("subscriptions", "POST", { billingType: "PIX" })).rejects.toThrow("Cobranças Asaas estão desativadas");
    await expect(asaasRequest("subscriptions/sub_test", "DELETE")).rejects.toThrow("Cobranças Asaas estão desativadas");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("não faz requisição quando ASAAS_API_KEY não está configurada", async () => {
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(asaasRequest("customers")).rejects.toThrow("ASAAS_API_KEY");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
