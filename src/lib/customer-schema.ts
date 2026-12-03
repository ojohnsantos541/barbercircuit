import { z } from "zod";

/**
 * Stores Brazilian phone numbers in international format (55 + DDD + number).
 * Legacy records with or without the country code compare as the same number.
 * Explicit international prefixes other than +55 are preserved without adding 55.
 */
export function normalizeCustomerPhone(phone: string) {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  if (trimmed.startsWith("+") && !trimmed.startsWith("+55")) return digits;
  if ((digits.length === 10 || digits.length === 11)) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return digits;
  return digits;
}

export function findCustomerByPhone<T extends { id: string; phone: string | null }>(
  customers: T[],
  phone: string | null,
  excludeId?: string,
):
  | { kind: "none" }
  | { kind: "match"; customer: T }
  | { kind: "ambiguous" } {
  const normalizedPhone = phone ? normalizeCustomerPhone(phone) : null;
  if (!normalizedPhone) return { kind: "none" };
  const matches = customers.filter(
    (customer) =>
      customer.id !== excludeId &&
      normalizeCustomerPhone(customer.phone ?? "") === normalizedPhone,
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
