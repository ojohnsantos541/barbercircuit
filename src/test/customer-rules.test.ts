import { describe, expect, it } from "vitest";
import { customerSchema, normalizeCustomerPhone } from "@/lib/customer-schema";

const base = { name: "João", phone: "", email: "", notes: "" };
describe("regras de clientes", () => {
  it("exige nome", () => expect(customerSchema.safeParse({ ...base, name: " " }).success).toBe(false));
  it("aceita e-mail vazio", () => expect(customerSchema.safeParse(base).success).toBe(true));
  it("rejeita e-mail inválido", () => expect(customerSchema.safeParse({ ...base, email: "joao" }).success).toBe(false));
  it("normaliza telefone ignorando símbolos", () => expect(normalizeCustomerPhone("(11) 99999-9999")).toBe("11999999999"));
  it("considera telefone vazio como ausente", () => expect(normalizeCustomerPhone("")).toBeNull());
});