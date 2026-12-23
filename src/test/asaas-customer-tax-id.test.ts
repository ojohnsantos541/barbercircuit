import { afterEach, describe, expect, it, vi } from "vitest";
import { assertAsaasCustomerTaxId, getAsaasCustomerTaxId } from "@/lib/asaas.server";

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

  it("interrompe quando o cadastro Asaas não possui CPF/CNPJ", async () => {
    mockCustomer(undefined);

    await expect(getAsaasCustomerTaxId("cus_test123"))
      .rejects.toThrow("não possui CPF/CNPJ");
  });

  it("interrompe quando o Asaas retorna o documento vazio", async () => {
    mockCustomer(null);

    await expect(getAsaasCustomerTaxId("cus_test123"))
      .rejects.toThrow("não possui CPF/CNPJ");
  });
});
