import { z } from 'zod';

const paymentSchema = z.object({
  id: z.string().startsWith('pay_'), subscription: z.string().nullable().optional(), externalReference: z.string().nullable().optional(),
  status: z.string(), value: z.number(), originalValue: z.number().nullable().optional(), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), invoiceUrl: z.string().nullable().optional(),
});
export type AsaasPayment = z.infer<typeof paymentSchema>;
export const asaasPaymentSchema = paymentSchema;
export const asaasSubscriptionSchema = z.object({ id: z.string().startsWith('sub_'), externalReference: z.string().nullable().optional(), status: z.string().optional(), customer: z.string().optional() });
export async function asaasRequest(path: string, method = 'GET', body?: unknown) {
  const token = process.env['LOVABLE_API_KEY'];
  const key = process.env['ASAAS_CONNECTION_KEY'];
  if (!token || !key) throw new Error('A conexão com o Asaas ainda não está disponível.');
  const response = await fetch(`https://connector-gateway.lovable.dev/asaas/${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, 'X-Connection-Api-Key': key, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    const text = await response.text();
    // Provider bodies may contain buyer information: retain status/code, not raw PII.
    let code = 'UNKNOWN';
    try { const parsed = z.object({ errors: z.array(z.object({ code: z.string() })) }).safeParse(JSON.parse(text)); if (parsed.success) code = parsed.data.errors[0]?.code ?? code; } catch { /* non-JSON gateway response */ }
    console.error('[Asaas]', response.status, code);
    throw new Error(`Asaas recusou a solicitação (${response.status}, ${code}). Verifique a conta de testes ou tente novamente.`);
  }
  return await response.json() as unknown;
}
export async function listAsaasPayments(subscriptionId: string) {
  return z.object({ data: z.array(paymentSchema) }).parse(await asaasRequest(`subscriptions/${encodeURIComponent(subscriptionId)}/payments?limit=100`)).data;
}
