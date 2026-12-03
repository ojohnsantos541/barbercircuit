import { z } from "zod";

export function normalizeCustomerPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits || null;
}

export function findCustomerByPhone<T extends { id: string; phone: string | null }>(
  customers: T[],
  phone: string | null,
  excludeId?: string,
):
  | { kind: "none" }
  | { kind: "match"; customer: T }
  | { kind: "ambiguous" } {
  if (!phone) return { kind: "none" };
  const matches = customers.filter(
    (customer) => customer.id !== excludeId && normalizeCustomerPhone(customer.phone ?? "") === phone,
  );
  if (matches.length > 1) return { kind: "ambiguous" };
  const customer = matches[0];
  if (customer) return { kind: "match", customer };
  return { kind: "none" };
}

export const customerSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome."),
  phone: z.string().trim(),
  email: z.union([z.literal(""), z.string().trim().email("E-mail inválido.")]),
  notes: z.string().trim(),
});
export const customerIdSchema = z.object({ id: z.string().uuid() });
