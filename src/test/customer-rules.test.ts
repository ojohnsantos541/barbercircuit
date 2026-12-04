import { describe, expect, it } from "vitest";
import { customerSchema, normalizeCustomerPhone } from "@/lib/customer-schema";

const base = { name: "João", phone: "", email: "", notes: "" };

describe("regras de clientes", () => {
  it("exige nome", () => expect(customerSchema.safeParse({ ...base, name: " " }).success).toBe(false));
  it("aceita e-mail vazio", () => expect(customerSchema.safeParse(base).success).toBe(true));
  it("rejeita e-mail inválido", () => expect(customerSchema.safeParse({ ...base, email: "joao" }).success).toBe(false));
  it("adiciona 55 automaticamente a telefone brasileiro com DDD", () => {
    expect(normalizeCustomerPhone("(11) 99999-9999")).toBe("5511999999999");
  });
  it("não duplica o 55 quando ele já foi informado", () => {
    expect(normalizeCustomerPhone("+55 (11) 99999-9999")).toBe("5511999999999");
  });
  it("mantém números internacionais já completos", () => {
    expect(normalizeCustomerPhone("+1 202 555 0100")).toBe("12025550100");
  });
  it("considera telefone vazio como ausente", () => expect(normalizeCustomerPhone("")).toBeNull());
  it("aceita telefones repetidos como dados de contato independentes", () => {
    const first = customerSchema.safeParse({ ...base, phone: "(11) 99999-9999", email: "first@example.com" });
    const second = customerSchema.safeParse({ ...base, phone: "(11) 99999-9999", email: "second@example.com" });
    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
  });
});
