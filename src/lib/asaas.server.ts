import { z } from 'zod';

const paymentSchema = z.object({
  id: z.string().startsWith('pay_'), subscription: z.string().nullable().optional(), externalReference: z.string().nullable().optional(),
  status: z.string(), value: z.number(), originalValue: z.number().nullable().optional(), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), invoiceUrl: z.string().nullable().optional(),
});
export type AsaasPayment = z.infer<typeof paymentSchema>;
export const asaasPaymentSchema = paymentSchema;
export const asaasSubscriptionSchema = z.object({ id: z.string().startsWith('sub_'), externalReference: z.string().nullable().optional(), status: z.string().optional(), customer: z.string().optional() });
const ASAAS_API_BASE_URLS = {
  sandbox: 'https://api-sandbox.asaas.com/v3',
  production: 'https://api.asaas.com/v3',
} as const;

export function getAsaasEnvironment(): 'sandbox' | 'production' {
  const environment = process.env['ASAAS_ENVIRONMENT'];
  if (environment !== 'sandbox' && environment !== 'production') {
    throw new Error('Configure ASAAS_ENVIRONMENT como sandbox ou production no servidor.');
  }
  return environment;
}

export function assertAsaasEnvironment(recordEnvironment: string) {
  if (recordEnvironment !== getAsaasEnvironment()) {
    throw new Error('Esta assinatura pertence a outro ambiente do Asaas e não pode ser processada nesta configuração.');
  }
}

function getAsaasApiBaseUrl() {
  return ASAAS_API_BASE_URLS[getAsaasEnvironment()];
}

export function isAsaasBillingEnabled() {
  return process.env['ASAAS_BILLING_ENABLED'] === 'true';
}

export async function asaasRequest(path: string, method = 'GET', body?: unknown) {
  if (!isAsaasBillingEnabled()) {
    throw new Error('Cobranças Asaas estão desativadas neste ambiente.');
  }
  const apiKey = process.env['ASAAS_API_KEY'];
  if (!apiKey) throw new Error('A chave ASAAS_API_KEY não está configurada no servidor.');
  const normalizedPath = path.replace(/^\/+/, '');
  const apiBaseUrl = getAsaasApiBaseUrl();
  const response = await fetch(`${apiBaseUrl}/${normalizedPath}`, {
    method,
    headers: { access_token: apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20000),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) {
    const text = await response.text();
    // Provider bodies may contain buyer information: retain status/code, not raw PII.
    let code = 'UNKNOWN';
    try { const parsed = z.object({ errors: z.array(z.object({ code: z.string() })) }).safeParse(JSON.parse(text)); if (parsed.success) code = parsed.data.errors[0]?.code ?? code; } catch { /* non-JSON gateway response */ }
    console.error('[Asaas]', response.status, code);
    throw new Error(`Asaas recusou a solicitação (${response.status}, ${code}). Verifique a configuração da conta ou tente novamente.`);
  }
  return await response.json() as unknown;
}
export async function listAsaasPayments(subscriptionId: string) {
  return z.object({ data: z.array(paymentSchema) }).parse(await asaasRequest(`subscriptions/${encodeURIComponent(subscriptionId)}/payments?limit=100`)).data;
}
