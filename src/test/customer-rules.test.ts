import { describe, expect, it } from "vitest";
import { customerSchema, findCustomerByPhone, normalizeCustomerPhone } from "@/lib/customer-schema";

const base = { name: "João", phone: "", email: "", notes: "" };
const customers = [
  { id: "a", phone: "(11) 99999-9999" },
  { id: "b", phone: "21988887777" },
];

describe("regras de clientes", () => {
  it("exige nome", () => expect(customerSchema.safeParse({ ...base, name: " " }).success).toBe(false));
  it("aceita e-mail vazio", () => expect(customerSchema.safeParse(base).success).toBe(true));
  it("rejeita e-mail inválido", () => expect(customerSchema.safeParse({ ...base, email: "joao" }).success).toBe(false));
  it("normaliza telefone ignorando símbolos", () => expect(normalizeCustomerPhone("(11) 99999-9999")).toBe("11999999999"));
  it("considera telefone vazio como ausente", () => expect(normalizeCustomerPhone("")).toBeNull());
  it("encontra cadastro existente mesmo com formatação diferente", () => {
    expect(findCustomerByPhone(customers, "11999999999")).toEqual({ kind: "match", customer: customers[0] });
  });
  it("ignora o próprio cadastro durante a edição", () => {
    expect(findCustomerByPhone(customers, "11999999999", "a")).toEqual({ kind: "none" });
  });
  it("sinaliza mais de um cadastro correspondente sem escolher arbitrariamente", () => {
    expect(findCustomerByPhone([...customers, { id: "c", phone: "11999999999" }], "11999999999")).toEqual({ kind: "ambiguous" });
  });
});
