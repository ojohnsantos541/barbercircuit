import { z } from "zod";

/**
 * Stores Brazilian phone numbers in international format (55 + DDD + number).
 * This is formatting only: phone numbers are contact details, not customer identity.
 */
export function normalizeCustomerPhone(phone: string) {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  if (trimmed.startsWith("+") && !trimmed.startsWith("+55")) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return digits;
  return digits;
}

export const customerSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome."),
  phone: z.string().trim(),
  email: z.union([z.literal(""), z.string().trim().email("E-mail inválido.")]),
  notes: z.string().trim(),
});
export const customerIdSchema = z.object({ id: z.string().uuid() });
