import { describe, expect, it } from "vitest";
import { customerSchema, findCustomerByPhone, normalizeCustomerPhone } from "@/lib/customer-schema";

const base = { name: "João", phone: "", email: "", notes: "" };
const customers = [
  { id: "a", phone: "(11) 99999-9999" },
  { id: "b", phone: "5521988887777" },
];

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
  it("encontra cadastro antigo sem 55 quando a busca inclui 55", () => {
    expect(findCustomerByPhone(customers, "5511999999999")).toEqual({ kind: "match", customer: customers[0] });
  });
  it("encontra cadastro antigo com 55 quando a busca não inclui 55", () => {
    expect(findCustomerByPhone([{ id: "a", phone: "5511999999999" }], "11999999999")).toEqual({
      kind: "match",
      customer: { id: "a", phone: "5511999999999" },
    });
  });
  it("ignora o próprio cadastro durante a edição", () => {
    expect(findCustomerByPhone(customers, "11999999999", "a")).toEqual({ kind: "none" });
  });
  it("sinaliza mais de um cadastro correspondente sem escolher arbitrariamente", () => {
    expect(findCustomerByPhone([...customers, { id: "c", phone: "5511999999999" }], "11999999999")).toEqual({ kind: "ambiguous" });
  });
});
