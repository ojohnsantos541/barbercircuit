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
        headers: expect.objectContaining({
          access_token: "production-secret",
          "User-Agent": "BarberCircuit/1.0",
        }),
        cache: "no-store",
        redirect: "manual",
      }),
    );
  });

  it("rejeita redirecionamentos sem segui-los e registra somente status e hostname", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "must-not-be-logged");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 302,
      headers: new Headers({ location: "https://gateway.example.test/redirect?token=private-token" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(asaasRequest("payments?customer=private-id")).rejects.toThrow("unexpected redirect");

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: "manual" });
    expect(log).toHaveBeenCalledWith("[Asaas redirect rejected]", {
      redirectStatus: 302,
      redirectHost: "gateway.example.test",
    });
    const serializedLog = JSON.stringify(log.mock.calls);
    expect(serializedLog).not.toContain("private-token");
    expect(serializedLog).not.toContain("private-id");
    expect(serializedLog).not.toContain("must-not-be-logged");
    expect(serializedLog).not.toContain("/redirect");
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

  it("registra somente códigos de rede permitidos quando o fetch falha", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "must-not-be-logged");
    const fetchMock = vi.fn().mockRejectedValue(
      new TypeError("fetch failed", { cause: { code: "ECONNRESET", detail: "private detail" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(asaasRequest("payments?customer=private-id")).rejects.toThrow("fetch failed");

    expect(log).toHaveBeenCalledWith("[Asaas network request failed]", {
      errorType: "TypeError",
      causePresent: true,
      causeKind: "object",
      fetchFailureCategory: "fetch_failed",
      networkCode: "ECONNRESET",
      abortSignalTimeoutAvailable: true,
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("must-not-be-logged");
    expect(JSON.stringify(log.mock.calls)).not.toContain("private-id");
    expect(JSON.stringify(log.mock.calls)).not.toContain("private detail");
  });

  it("registra o tipo conhecido da causa sem expor mensagens internas", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "must-not-be-logged");
    const cause = new Error("private connection detail");
    cause.name = "ConnectTimeoutError";
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed", { cause }));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(asaasRequest("payments")).rejects.toThrow("fetch failed");

    expect(log).toHaveBeenCalledWith("[Asaas network request failed]", {
      errorType: "TypeError",
      causePresent: true,
      causeKind: "error",
      fetchFailureCategory: "fetch_failed",
      causeType: "ConnectTimeoutError",
      abortSignalTimeoutAvailable: true,
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("private connection detail");
    expect(JSON.stringify(log.mock.calls)).not.toContain("must-not-be-logged");
  });

  it("não expõe códigos ou mensagens de causa que não estejam na lista permitida", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "must-not-be-logged");
    const fetchMock = vi.fn().mockRejectedValue(
      new TypeError("fetch failed", { cause: { code: "SECRET_INTERNAL_CODE", detail: "private detail" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(asaasRequest("payments")).rejects.toThrow("fetch failed");

    expect(log).toHaveBeenCalledWith("[Asaas network request failed]", {
      errorType: "TypeError",
      causePresent: true,
      causeKind: "object",
      fetchFailureCategory: "fetch_failed",
      abortSignalTimeoutAvailable: true,
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("SECRET_INTERNAL_CODE");
    expect(JSON.stringify(log.mock.calls)).not.toContain("private detail");
  });
  it("identifica quando a causa é uma string sem registrar seu conteúdo", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "must-not-be-logged");
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed", { cause: "private cause text" }));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(asaasRequest("payments")).rejects.toThrow("fetch failed");

    expect(log).toHaveBeenCalledWith("[Asaas network request failed]", {
      errorType: "TypeError",
      causePresent: true,
      causeKind: "string",
      fetchFailureCategory: "fetch_failed",
      abortSignalTimeoutAvailable: true,
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("private cause text");
    expect(JSON.stringify(log.mock.calls)).not.toContain("must-not-be-logged");
  });

  it("identifica quando a causa não foi fornecida", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "must-not-be-logged");
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(asaasRequest("payments")).rejects.toThrow("fetch failed");

    expect(log).toHaveBeenCalledWith("[Asaas network request failed]", {
      errorType: "TypeError",
      causePresent: false,
      causeKind: "undefined",
      fetchFailureCategory: "fetch_failed",
      abortSignalTimeoutAvailable: true,
    });
  });

 
  it("normaliza espaços externos da chave e rejeita caracteres de controle antes da rede", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "  production-secret  ");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "cus_test" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(asaasRequest("customers")).resolves.toEqual({ id: "cus_test" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.asaas.com/v3/customers",
      expect.objectContaining({
        headers: expect.objectContaining({ access_token: "production-secret" }),
      }),
    );

    vi.stubEnv("ASAAS_API_KEY", "production-secret\ninvalid");
    fetchMock.mockClear();
    await expect(asaasRequest("customers")).rejects.toThrow("caracteres de controle inválidos");
    expect(fetchMock).not.toHaveBeenCalled();
  });


  it("mantém o timeout alternativo ativo até terminar de ler o corpo da resposta", async () => {
    vi.useFakeTimers();
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "production-secret");
    vi.stubGlobal("AbortSignal", class {});

    let bodySignal: AbortSignal | undefined;
    const json = vi.fn(() => new Promise((_, reject) => {
      bodySignal?.addEventListener("abort", () => reject(bodySignal?.reason), { once: true });
    }));
    const fetchMock = vi.fn().mockImplementation(async (_url, options) => {
      bodySignal = options.signal;
      return { ok: true, status: 200, headers: new Headers(), json };
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const request = asaasRequest("payments?limit=1");
      const requestResult = request.then(
        (value) => ({ status: "resolved" as const, value }),
        (error) => ({ status: "rejected" as const, error }),
      );
      await Promise.resolve();
      await Promise.resolve();

      expect(json).toHaveBeenCalledOnce();
      expect(bodySignal).toBeDefined();
      expect(bodySignal?.aborted).toBe(false);

      await vi.advanceTimersByTimeAsync(20000);

      const result = await requestResult;
      expect(result.status).toBe("rejected");
      expect(bodySignal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("envia a requisição mesmo quando o runtime não oferece AbortSignal.timeout", async () => {
    vi.stubEnv("ASAAS_ENVIRONMENT", "production");
    vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
    vi.stubEnv("ASAAS_API_KEY", "production-secret");
    vi.stubGlobal("AbortSignal", class {});
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "cus_test" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(asaasRequest("payments?limit=1")).resolves.toEqual({ id: "cus_test" });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[1]).toHaveProperty("signal");
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeDefined();
  });
});