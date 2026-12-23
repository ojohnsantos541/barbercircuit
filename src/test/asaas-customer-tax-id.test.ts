import { afterEach, describe, expect, it, vi } from "vitest";
import { assertAsaasCustomerTaxId, ensureAsaasCustomerTaxId, getAsaasCustomerTaxId } from "@/lib/asaas.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function mockCustomer(cpfCnpj: string | null | undefined) {
  vi.stubEnv("ASAAS_ENVIRONMENT", "production");
  vi.stubEnv("ASAAS_BILLING_ENABLED", "true");
  vi.stubEnv("ASAAS_API_KEY", "test-secret");

  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => ({
      id: "cus_test123",
      ...(cpfCnpj === undefined ? {} : { cpfCnpj }),
    }),
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("documento do cliente Asaas", () => {
  it("recupera e normaliza o CPF/CNPJ salvo no Asaas", async () => {
    const fetchMock = mockCustomer("123.456.789-09");

    await expect(getAsaasCustomerTaxId("cus_test123")).resolves.toBe("12345678909");

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.asaas.com/v3/customers/cus_test123");
  });

  it("aceita o documento salvo quando corresponde ao documento esperado", async () => {
    mockCustomer("12345678909");

    await expect(assertAsaasCustomerTaxId("cus_test123", "123.456.789-09")).resolves.toBeUndefined();
  });

  it("interrompe quando o documento informado diverge do cadastro Asaas", async () => {
    mockCustomer("12345678909");

    await expect(assertAsaasCustomerTaxId("cus_test123", "98765432100"))
      .rejects.toThrow("não corresponde ao titular cadastrado no Asaas");
  });

  it("atualiza o CPF/CNPJ divergente no mesmo cadastro Asaas e confirma a alteração", async () => {
    const fetchMock = mockCustomer("12345678909");
    fetchMock.mockResolvedValueOnce({
      ok: true, status: 200, headers: new Headers(),
      json: async () => ({ id: "cus_test123", cpfCnpj: "12345678909" }),
    }).mockResolvedValueOnce({
      ok: true, status: 200, headers: new Headers(),
      json: async () => ({ id: "cus_test123", cpfCnpj: "98765432100" }),
    }).mockResolvedValueOnce({
      ok: true, status: 200, headers: new Headers(),
      json: async () => ({ id: "cus_test123", cpfCnpj: "98765432100" }),
    });

    await expect(ensureAsaasCustomerTaxId("cus_test123", "987.654.321-00")).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      method: "PUT",
      body: JSON.stringify({ cpfCnpj: "98765432100" }),
    });
    expect(fetchMock.mock.calls[2]?.[0]).toBe("https://api.asaas.com/v3/customers/cus_test123");
  });

  it("identifica quando o cadastro Asaas ainda não possui CPF/CNPJ", async () => {
    mockCustomer(undefined);

    await expect(getAsaasCustomerTaxId("cus_test123")).resolves.toBeNull();
  });

  it("completa um documento ausente somente após confirmar que ele não existe", async () => {
    const fetchMock = mockCustomer(undefined);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({ id: "cus_test123" }),
    }).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({ id: "cus_test123", cpfCnpj: "12345678909" }),
    }).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({ id: "cus_test123", cpfCnpj: "12345678909" }),
    });

    await expect(ensureAsaasCustomerTaxId("cus_test123", "123.456.789-09")).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      method: "PUT",
      body: JSON.stringify({ cpfCnpj: "12345678909" }),
    });
  });

  it("não altera o cadastro quando o documento está ausente e nenhum foi informado", async () => {
    const fetchMock = mockCustomer(undefined);

    await expect(ensureAsaasCustomerTaxId("cus_test123", ""))
      .rejects.toThrow("não possui CPF/CNPJ");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("não solicita CPF novamente nem altera o cadastro quando a consulta ao Asaas falha", async () => {
    const fetchMock = mockCustomer(undefined);
    fetchMock.mockRejectedValueOnce(new Error("network error"));

    await expect(ensureAsaasCustomerTaxId("cus_test123", ""))
      .rejects.toThrow("network error");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("identifica quando o Asaas retorna o documento vazio", async () => {
    mockCustomer(null);

    await expect(getAsaasCustomerTaxId("cus_test123")).resolves.toBeNull();
  });
});
