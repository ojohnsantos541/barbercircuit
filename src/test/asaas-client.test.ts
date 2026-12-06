import { afterEach, describe, expect, it, vi } from "vitest";
import { asaasRequest } from "@/lib/asaas.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("cliente Asaas Sandbox", () => {
  it("usa a chave do servidor e envia as requisições somente ao endpoint Sandbox", async () => {
    vi.stubEnv("ASAAS_API_KEY", "sandbox-secret");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "cus_test" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(asaasRequest("/customers?limit=1")).resolves.toEqual({ id: "cus_test" });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://sandbox.asaas.com/api/v3/customers?limit=1",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ access_token: "sandbox-secret" }),
        cache: "no-store",
        redirect: "error",
      }),
    );
  });

  it("não faz requisição quando ASAAS_API_KEY não está configurada", async () => {
    vi.stubEnv("ASAAS_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(asaasRequest("customers")).rejects.toThrow("ASAAS_API_KEY");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
