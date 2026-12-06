import { z } from 'zod';
import { timingSafeEqual } from 'node:crypto';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { billingDb } from './billing-db';
import { coverageUntil, safeAsaasUrl } from './billing-rules';
import { asaasRequest, asaasPaymentSchema, asaasSubscriptionSchema, getAsaasEnvironment, type AsaasPayment } from './asaas.server';

export function secureTokenEqual(actual: string | null, expected: string | undefined) {
  if (!actual || !expected) return false;
  const a = new TextEncoder().encode(actual), b = new TextEncoder().encode(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function confirmAsaasPayment(paymentId: string, eventId?: string) {
  const db = billingDb(supabaseAdmin);
  const localPayment = await db.from('billing_payments').select('subscription_id').eq('asaas_payment_id', paymentId).maybeSingle();
  if (localPayment.error) throw new Error('Não foi possível localizar o pagamento.');
  if (!localPayment.data) return false;
  const localSubscription = await db.from('billing_subscriptions').select('id')
    .eq('id', localPayment.data.subscription_id).eq('environment', getAsaasEnvironment()).maybeSingle();
  if (localSubscription.error) throw new Error('Não foi possível conferir o ambiente do pagamento.');
  if (!localSubscription.data) return false;
  const payment = asaasPaymentSchema.parse(await asaasRequest(`payments/${encodeURIComponent(paymentId)}`));
  return applyVerifiedPayment(payment, eventId);
}

export async function applyVerifiedPayment(payment: AsaasPayment, eventId?: string) {
  if (!payment.subscription) return false; // The account may contain charges from other applications.
  const db = billingDb(supabaseAdmin);
  let result = await db.from('billing_subscriptions').select('*').eq('asaas_subscription_id', payment.subscription).maybeSingle();
  if (result.error) throw new Error('Não foi possível consultar a assinatura.');
  if (!result.data) {
    const remote = asaasSubscriptionSchema.parse(await asaasRequest(`subscriptions/${encodeURIComponent(payment.subscription)}`));
    if (!remote.externalReference || !z.string().uuid().safeParse(remote.externalReference).success) return false;
    result = await db.from('billing_subscriptions').select('*').eq('id', remote.externalReference)
      .eq('environment', getAsaasEnvironment()).maybeSingle();
    if (result.error) throw new Error('Não foi possível conferir a assinatura.');
    if (!result.data) return false;
    if (result.data.asaas_subscription_id && result.data.asaas_subscription_id !== payment.subscription) {
      // Late events from a previously cancelled subscription must not overwrite a newer subscription.
      return false;
    }
    if (remote.status === 'ACTIVE' && !result.data.asaas_subscription_id) {
      const save = await db.from('billing_subscriptions').update({ asaas_subscription_id: payment.subscription })
        .eq('id', result.data.id).is('asaas_subscription_id', null);
      if (save.error) throw new Error('Não foi possível vincular a assinatura.');
    }
  }
  const row = result.data;
  if (row.environment !== getAsaasEnvironment()) return false;
  if (!row.plan) throw new Error('Plano ainda não registrado.');
  const { error } = await db.rpc('apply_billing_payment', {
    p_subscription_id: row.id, p_payment_id: payment.id, p_status: payment.status,
    p_value_cents: Math.round((payment.originalValue ?? payment.value) * 100), p_due_date: payment.dueDate,
    p_invoice_url: safeAsaasUrl(payment.invoiceUrl), p_coverage_until: coverageUntil(payment.dueDate, row.plan),
    ...(eventId ? { p_event_id: eventId } : {}),
  });
  if (error) throw new Error('Não foi possível registrar a confirmação do pagamento.');
  return true;
}

const webhookSchema = z.object({
  id: z.string().min(1).max(200), event: z.string().min(1).max(100),
  payment: z.object({ id: z.string().startsWith('pay_').max(100) }).optional(),
  subscription: z.object({ id: z.string().startsWith('sub_').max(100) }).optional(),
});
const paymentEvents = new Set(['PAYMENT_CREATED','PAYMENT_UPDATED','PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_OVERDUE','PAYMENT_REFUNDED','PAYMENT_DELETED','PAYMENT_CHARGEBACK_REQUESTED','PAYMENT_CHARGEBACK_DISPUTE','PAYMENT_AWAITING_CHARGEBACK_REVERSAL']);

export async function handleAsaasWebhook(request: Request) {
  const webhookToken = process.env['ASAAS_WEBHOOK_TOKEN'] ?? process.env['ASAAS_CONNECTION_WEBHOOK_TOKEN'];
  if (!secureTokenEqual(request.headers.get('asaas-access-token'), webhookToken)) return new Response('Unauthorized', { status: 401 });
  const text = await request.text();
  if (text.length > 262144) return new Response('Too large', { status: 413 });
  let input: unknown;
  try { input = JSON.parse(text); } catch { return new Response('Invalid JSON', { status: 400 }); }
  const parsed = webhookSchema.safeParse(input);
  if (!parsed.success) return new Response('Invalid event', { status: 400 });
  const event = parsed.data;
  try {
    if (paymentEvents.has(event.event)) {
      if (!event.payment) return new Response('Missing payment', { status: 400 });
      await confirmAsaasPayment(event.payment.id, event.id);
    } else if (event.event === 'SUBSCRIPTION_DELETED' || event.event === 'SUBSCRIPTION_INACTIVATED') {
      if (!event.subscription) return new Response('Missing subscription', { status: 400 });
      // Re-read provider state: an old delivered event must not cancel a reactivated subscription.
      const remote = asaasSubscriptionSchema.parse(await asaasRequest(`subscriptions/${encodeURIComponent(event.subscription.id)}`));
      if (remote.status !== 'ACTIVE') {
        const { error } = await billingDb(supabaseAdmin).from('billing_subscriptions').update({ status: 'cancelled' }).eq('asaas_subscription_id', event.subscription.id).eq('environment', getAsaasEnvironment());
        if (error) throw new Error('Subscription update failed');
      }
    }
    return Response.json({ received: true });
  } catch {
    console.error('[Asaas webhook] Event processing failed');
    return new Response('Retry later', { status: 500 });
  }
}

export async function reconcileAsaasBilling() {
  const today = new Date().toISOString().slice(0,10);
  const since = new Date(Date.now()-7*86400000).toISOString().slice(0,10);
  const yesterday = new Date(Date.now()-86400000).toISOString().slice(0,10);
  let processed = 0;
  for (const filter of [`dueDate[ge]=${since}&dueDate[le]=${today}`, `paymentDate[ge]=${yesterday}`]) {
    for (let offset=0; ; offset+=100) {
      const page = z.object({ data: z.array(asaasPaymentSchema), hasMore: z.boolean() }).parse(await asaasRequest(`payments?${filter}&limit=100&offset=${offset}`));
      for (const payment of page.data) {
        if (!payment.subscription) continue;
        const { data, error } = await billingDb(supabaseAdmin).from('billing_subscriptions').select('id').eq('asaas_subscription_id', payment.subscription).eq('environment', getAsaasEnvironment()).maybeSingle();
        if (error) throw new Error('Reconciliation read failed');
        if (data && await applyVerifiedPayment(payment)) processed++;
      }
      if (!page.hasMore) break;
    }
  }
  // Disputes can finish long after their due date.
  for (let offset=0; ; offset+=100) {
    const rows = await billingDb(supabaseAdmin).from('billing_payments').select('asaas_payment_id').in('status',['CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE']).order('id').range(offset,offset+99);
    if (rows.error) throw new Error('Disputes read failed');
    for (const row of rows.data ?? []) await confirmAsaasPayment(row.asaas_payment_id);
    if ((rows.data?.length ?? 0)<100) break;
  }
  return { processed };
}
