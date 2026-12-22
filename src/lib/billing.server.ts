import { z } from 'zod';
import { timingSafeEqual } from 'node:crypto';
import { createSupabaseAdminClient, supabaseAdmin } from '@/integrations/supabase/client.server';
import { billingDb } from './billing-db';
import { assertReconciliationTimeRemaining, coverageUntil, safeAsaasUrl } from './billing-rules';
import { asaasRequest, asaasPaymentSchema, asaasSubscriptionSchema, getAsaasEnvironment, isAsaasBillingEnabled, type AsaasPayment } from './asaas.server';

export function secureTokenEqual(actual: string | null, expected: string | undefined) {
  if (!actual || !expected) return false;
  const a = new TextEncoder().encode(actual), b = new TextEncoder().encode(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function confirmAsaasPayment(paymentId: string, eventId?: string, deadlineAt?: number, client = supabaseAdmin) {
  const db = billingDb(client);
  // Fetch the provider's canonical payment first. Payment Link-originated
  // recurring charges may arrive before a local billing_payments row exists.
  const payment = asaasPaymentSchema.parse(await asaasRequest(`payments/${encodeURIComponent(paymentId)}`));

  let localSubscription: { id: string; asaas_subscription_id: string | null } | null = null;
  if (payment.paymentLink) {
    const linked = await runReconciliationQuery(db.from('billing_subscriptions')
      .select('id,asaas_subscription_id')
      .eq('asaas_payment_link_id', payment.paymentLink)
      .eq('environment', getAsaasEnvironment()).maybeSingle(), deadlineAt, 'webhook_inbox');
    if (linked.error) throw new Error('Não foi possível localizar o vínculo do link de pagamento.');
    localSubscription = linked.data;

    // Retired links remain in the audit table so late provider events can be
    // reconciled without ever attaching an old subscription to a new checkout.
    if (!localSubscription) {
      const archived = await runReconciliationQuery(db.from('billing_payment_link_history')
        .select('external_reference_id,subscription_id,asaas_subscription_id')
        .eq('asaas_payment_link_id', payment.paymentLink)
        .eq('environment', getAsaasEnvironment()).maybeSingle(), deadlineAt, 'webhook_inbox');
      if (archived.error) throw new Error('Não foi possível consultar o histórico do link de pagamento.');
      if (archived.data) {
        if (!payment.subscription) {
          throw new Error('A cobrança do link arquivado ainda não possui assinatura vinculada no Asaas.');
        }
        // A retired checkout is audit-only. Verify ownership with the provider,
        // then persist the canonical payment separately without touching access,
        // paid_until, or the current subscription identifiers.
        const remote = asaasSubscriptionSchema.parse(
          await asaasRequest(`subscriptions/${encodeURIComponent(payment.subscription)}`),
        );
        if (remote.externalReference !== archived.data.external_reference_id) return false;
        const { error } = await runReconciliationQuery(db.from('billing_payment_link_payment_history').upsert({
          asaas_payment_id: payment.id,
          asaas_payment_link_id: payment.paymentLink,
          subscription_id: archived.data.subscription_id,
          environment: getAsaasEnvironment(),
          asaas_subscription_id: payment.subscription,
          status: payment.status,
          value_cents: Math.round((payment.originalValue ?? payment.value) * 100),
          due_date: payment.dueDate,
          invoice_url: safeAsaasUrl(payment.invoiceUrl),
          last_event_id: eventId ?? null,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'asaas_payment_id' }), deadlineAt, 'webhook_inbox');
        if (error) throw new Error('Não foi possível registrar o pagamento no histórico da contratação anterior.');
        return true;
      }
    }
  }

  // Native subscriptions (billingType UNDEFINED) are already linked locally
  // before the first hosted invoice is opened. Resolve their payment events by
  // subscription ID so the first invoice does not depend on a billing_payments row.
  if (payment.subscription && !localSubscription) {
    const linked = await runReconciliationQuery(db.from('billing_subscriptions')
      .select('id,asaas_subscription_id')
      .eq('asaas_subscription_id', payment.subscription)
      .eq('environment', getAsaasEnvironment()).maybeSingle(), deadlineAt, 'webhook_inbox');
    if (linked.error) throw new Error('Não foi possível localizar a assinatura vinculada ao pagamento.');
    localSubscription = linked.data;
  }

  // A recurring link must produce a subscription. If this payment came from
  // one of our links but the subscription is not visible yet, keep the inbox
  // event retryable instead of acknowledging it as processed.
  if (!payment.subscription) {
    if (localSubscription) throw new Error('A cobrança do link ainda não possui assinatura vinculada no Asaas.');
    return false;
  }

  if (localSubscription) {
    const current = await runReconciliationQuery(db.from('billing_subscriptions')
      .select('asaas_payment_link_id,asaas_subscription_id')
      .eq('id', localSubscription.id).eq('environment', getAsaasEnvironment()).maybeSingle(),
    deadlineAt, 'webhook_inbox');
    if (current.error || !current.data) throw new Error('Não foi possível conferir o vínculo atual da assinatura.');

    if (payment.paymentLink) {
      if (current.data.asaas_payment_link_id !== payment.paymentLink) {
        throw new Error('O link mudou durante a conciliação. A notificação será reprocessada pelo histórico.');
      }
      if (current.data.asaas_subscription_id && current.data.asaas_subscription_id !== payment.subscription) {
        throw new Error('O link possui outro identificador de assinatura. A notificação precisa de conferência.');
      }
      if (!current.data.asaas_subscription_id) {
        const saved = await runReconciliationQuery(db.from('billing_subscriptions')
          .update({ asaas_subscription_id: payment.subscription })
          .eq('id', localSubscription.id)
          .eq('asaas_payment_link_id', payment.paymentLink)
          .is('asaas_subscription_id', null)
          .select('id').maybeSingle(), deadlineAt, 'webhook_inbox');
        if (saved.error) throw new Error('Não foi possível vincular a assinatura criada pelo link.');
        if (!saved.data) throw new Error('O vínculo do link mudou durante a conciliação. A notificação será reprocessada.');
      }
    } else if (current.data.asaas_subscription_id !== payment.subscription) {
      return false;
    }
    localSubscription = { ...localSubscription, asaas_subscription_id: payment.subscription };
  }

  if (!localSubscription) {
    const localPayment = await runReconciliationQuery(db.from('billing_payments')
      .select('subscription_id').eq('asaas_payment_id', paymentId).maybeSingle(), deadlineAt, 'webhook_inbox');
    if (localPayment.error) throw new Error('Não foi possível localizar o pagamento.');
    if (!localPayment.data) return false;
    const existing = await runReconciliationQuery(db.from('billing_subscriptions').select('id,asaas_subscription_id')
      .eq('id', localPayment.data.subscription_id).eq('environment', getAsaasEnvironment()).maybeSingle(), deadlineAt, 'webhook_inbox');
    if (existing.error) throw new Error('Não foi possível conferir o ambiente do pagamento.');
    localSubscription = existing.data;
  }

  if (!localSubscription) return false;
  if (localSubscription.asaas_subscription_id !== payment.subscription) return false;
  return applyVerifiedPayment(payment, eventId, deadlineAt, client);
}

export async function applyVerifiedPayment(
  payment: AsaasPayment, eventId?: string, deadlineAt?: number, client = supabaseAdmin,
  allowSubscriptionBinding = true,
) {
  if (!payment.subscription) return false; // The account may contain charges from other applications.
  const db = billingDb(client);
  let result = await runReconciliationQuery(db.from('billing_subscriptions').select('*').eq('asaas_subscription_id', payment.subscription).maybeSingle(), deadlineAt, 'asaas_due_date_subscription_lookup');
  if (result.error) throw new Error('Não foi possível consultar a assinatura.');
  if (!result.data) {
    const remote = asaasSubscriptionSchema.parse(await asaasRequest(`subscriptions/${encodeURIComponent(payment.subscription)}`));
    if (!remote.externalReference || !z.string().uuid().safeParse(remote.externalReference).success) return false;
    result = await runReconciliationQuery(db.from('billing_subscriptions').select('*').eq('id', remote.externalReference)
      .eq('environment', getAsaasEnvironment()).maybeSingle(), deadlineAt, 'asaas_due_date_subscription_lookup');
    if (result.error) throw new Error('Não foi possível conferir a assinatura.');
    if (!result.data) return false;
    if (result.data.asaas_subscription_id && result.data.asaas_subscription_id !== payment.subscription) {
      // Late events from a previously cancelled subscription must not overwrite a newer subscription.
      return false;
    }
    if (allowSubscriptionBinding && remote.status === 'ACTIVE' && !result.data.asaas_subscription_id) {
      const save = await runReconciliationQuery(db.from('billing_subscriptions').update({ asaas_subscription_id: payment.subscription })
        .eq('id', result.data.id).is('asaas_subscription_id', null), deadlineAt, 'asaas_due_date_subscription_lookup');
      if (save.error) throw new Error('Não foi possível vincular a assinatura.');
    }
  }
  const row = result.data;
  if (row.environment !== getAsaasEnvironment()) return false;
  if (!row.plan) throw new Error('Plano ainda não registrado.');
  const { error } = await runReconciliationQuery(db.rpc('apply_billing_payment', {
    p_subscription_id: row.id, p_payment_id: payment.id, p_status: payment.status,
    p_value_cents: Math.round((payment.originalValue ?? payment.value) * 100), p_due_date: payment.dueDate,
    p_invoice_url: safeAsaasUrl(payment.invoiceUrl), p_coverage_until: coverageUntil(payment.dueDate, row.plan),
    ...(eventId ? { p_event_id: eventId } : {}),
  }), deadlineAt, 'asaas_due_date_apply_payment');
  if (error) throw new Error('Não foi possível registrar a confirmação do pagamento.');
  return true;
}

const webhookSchema = z.object({
  id: z.string().min(1).max(200), event: z.string().min(1).max(100),
  payment: z.object({ id: z.string().startsWith('pay_').max(100) }).optional(),
  subscription: z.object({ id: z.string().startsWith('sub_').max(100) }).optional(),
});
const paymentEvents = new Set(['PAYMENT_CREATED','PAYMENT_UPDATED','PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_OVERDUE','PAYMENT_REFUNDED','PAYMENT_DELETED','PAYMENT_CHARGEBACK_REQUESTED','PAYMENT_CHARGEBACK_DISPUTE','PAYMENT_AWAITING_CHARGEBACK_REVERSAL']);

type WebhookInboxEvent = {
  event_id: string; event_type: string; payment_id: string | null; subscription_id: string | null;
  status: 'pending' | 'processing' | 'processed'; attempts: number;
};

async function processAsaasWebhookEvent(event: WebhookInboxEvent, deadlineAt?: number, client = supabaseAdmin) {
  if (paymentEvents.has(event.event_type)) {
    if (!event.payment_id) throw new Error('Missing payment id');
    await confirmAsaasPayment(event.payment_id, event.event_id, deadlineAt, client);
    return;
  }
  if (event.event_type === 'SUBSCRIPTION_DELETED' || event.event_type === 'SUBSCRIPTION_INACTIVATED') {
    if (!event.subscription_id) throw new Error('Missing subscription id');
    // Re-read provider state: an old delivered event must not cancel a reactivated subscription.
    const remote = asaasSubscriptionSchema.parse(await asaasRequest(`subscriptions/${encodeURIComponent(event.subscription_id)}`));
    if (remote.status !== 'ACTIVE') {
      const { error } = await runReconciliationQuery(billingDb(client).from('billing_subscriptions').update({ status: 'cancelled' })
        .eq('asaas_subscription_id', event.subscription_id).eq('environment', getAsaasEnvironment()), deadlineAt, 'webhook_inbox');
      if (error) throw new Error('Subscription update failed');
    }
    return;
  }
  throw new Error('Unsupported queued webhook event');
}

async function runReconciliationQuery<T>(
  query: PromiseLike<T>,
  deadlineAt: number | undefined,
  stage: string,
): Promise<T> {
  ensureReconciliationTime(deadlineAt, stage);
  return await query;
}

function createReconciliationFetch(deadlineAt: number): typeof fetch {
  return async (input, init) => {
    ensureReconciliationTime(deadlineAt, 'webhook_inbox');
    const controller = new AbortController();
    const callerSignal = init?.signal;
    const abortFromCaller = () => controller.abort(callerSignal?.reason);
    if (callerSignal?.aborted) abortFromCaller();
    else callerSignal?.addEventListener('abort', abortFromCaller, { once: true });

    const timeout = setTimeout(
      () => controller.abort(new Error('Reconciliation time budget exceeded')),
      Math.max(1, deadlineAt - Date.now() - 25_000),
    );
    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
      callerSignal?.removeEventListener('abort', abortFromCaller);
    }
  };
}

function ensureReconciliationTime(deadlineAt: number | undefined, stage: string) {
  if (deadlineAt === undefined) return;
  try {
    assertReconciliationTimeRemaining(deadlineAt);
  } catch {
    const error = new Error('Reconciliation time budget exceeded');
    Object.defineProperty(error, 'reconciliationStage', { value: stage, configurable: true });
    throw error;
  }
}

/** Process persisted deliveries only while billing is explicitly enabled. */
export async function processPendingAsaasWebhookEvents(limit = 25, deadlineAt?: number, client = supabaseAdmin) {
  if (!isAsaasBillingEnabled()) return { processed: 0, failed: 0 };
  const db = billingDb(client);
  const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
  const recovered = await runReconciliationQuery(db.from('billing_webhook_inbox').update({ status: 'pending', updated_at: new Date().toISOString() })
    .eq('status', 'processing').lt('updated_at', staleBefore), deadlineAt, 'webhook_inbox');
  if (recovered.error) throw new Error('Could not recover stale webhook deliveries');

  const pending = await runReconciliationQuery(db.from('billing_webhook_inbox').select('event_id,event_type,payment_id,subscription_id,status,attempts')
    .eq('status', 'pending').order('received_at', { ascending: true }).limit(Math.max(1, Math.min(limit, 100))), deadlineAt, 'webhook_inbox');
  if (pending.error) throw new Error('Could not read pending webhook deliveries');
  let processed = 0, failed = 0;
  for (const item of pending.data ?? []) {
    ensureReconciliationTime(deadlineAt, 'webhook_inbox');
    const claim = await runReconciliationQuery(db.from('billing_webhook_inbox').update({
      status: 'processing', attempts: item.attempts + 1, last_error: null, updated_at: new Date().toISOString(),
    }).eq('event_id', item.event_id).eq('status', 'pending')
       .select('event_id').maybeSingle(), deadlineAt, 'webhook_inbox');
    if (claim.error) throw new Error('Could not claim webhook delivery');
    if (!claim.data) continue;
    try {
      ensureReconciliationTime(deadlineAt, 'webhook_inbox');
      await processAsaasWebhookEvent(item as WebhookInboxEvent, deadlineAt, client);
      const done = await runReconciliationQuery(db.from('billing_webhook_inbox').update({
        status: 'processed', processed_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString(),
      }).eq('event_id', item.event_id).eq('status', 'processing'), deadlineAt, 'webhook_inbox');
      if (done.error) throw new Error('Could not mark webhook delivery processed');
      processed++;
    } catch {
      const retry = await runReconciliationQuery(db.from('billing_webhook_inbox').update({
        status: 'pending', last_error: 'Processing failed; delivery will be retried', updated_at: new Date().toISOString(),
      }).eq('event_id', item.event_id).eq('status', 'processing'), deadlineAt, 'webhook_inbox');
      if (retry.error) throw new Error('Could not release failed webhook delivery');
      failed++;
      console.error('[Asaas webhook] Queued event processing failed');
    }
  }
  return { processed, failed };
}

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
  const isPaymentEvent = paymentEvents.has(event.event);
  const isSubscriptionEvent = event.event === 'SUBSCRIPTION_DELETED' || event.event === 'SUBSCRIPTION_INACTIVATED';
  if (!isPaymentEvent && !isSubscriptionEvent) return Response.json({ received: true, ignored: true });
  if (isPaymentEvent && !event.payment) return new Response('Missing payment', { status: 400 });
  if (isSubscriptionEvent && !event.subscription) return new Response('Missing subscription', { status: 400 });

  // A 2xx response means the delivery is durably stored. Processing is retried
  // by the protected reconciliation endpoint, so provider retries cannot be
  // triggered merely because an older queued event is ahead of this delivery.
  try {
    const { error } = await billingDb(supabaseAdmin).from('billing_webhook_inbox').upsert({
      event_id: event.id, event_type: event.event,
      payment_id: event.payment?.id ?? null, subscription_id: event.subscription?.id ?? null,
      status: 'pending', updated_at: new Date().toISOString(),
    }, { onConflict: 'event_id', ignoreDuplicates: true });
    if (error) throw new Error('Webhook persistence failed');
  } catch {
    console.error('[Asaas webhook] Event persistence failed');
    return new Response('Retry later', { status: 500 });
  }

  if (!isAsaasBillingEnabled()) return Response.json({ received: true, queued: true });

  // Best-effort fast path. The durable inbox remains the source of truth;
  // failures are intentionally left queued for the scheduled reconciler.
  try {
    await processPendingAsaasWebhookEvents(25);
  } catch {
    console.error('[Asaas webhook] Immediate processing failed; event remains queued');
  }
  return Response.json({ received: true, queued: true });
}

export async function reconcileAsaasBilling() {
  if (!isAsaasBillingEnabled()) return { status: 'skipped_billing_disabled' as const, processed: 0, queued: 0, queuedFailed: 0 };

  let stage:
    | 'webhook_inbox'
    | 'asaas_due_date_payments'
    | 'asaas_due_date_request'
    | 'asaas_due_date_response_validation'
    | 'asaas_due_date_payment_iteration'
    | 'asaas_due_date_subscription_lookup'
    | 'asaas_due_date_apply_payment'
    | 'asaas_payment_date_payments'
    | 'chargebacks' = 'webhook_inbox';

  const deadlineAt = Date.now() + 210_000;
  const reconciliationClient = createSupabaseAdminClient(createReconciliationFetch(deadlineAt));
  try {
    ensureReconciliationTime(deadlineAt, stage);
    const queued = await processPendingAsaasWebhookEvents(25, deadlineAt, reconciliationClient);
    const today = new Date().toISOString().slice(0, 10);
    const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    let processed = 0;

    for (const [index, filter] of [
      `dueDate[ge]=${since}&dueDate[le]=${today}`,
      `paymentDate[ge]=${yesterday}`,
    ].entries()) {
      stage = index === 0 ? 'asaas_due_date_payments' : 'asaas_payment_date_payments';
      for (let offset = 0; ; offset += 100) {
        stage = index === 0 ? 'asaas_due_date_request' : 'asaas_payment_date_payments';
        ensureReconciliationTime(deadlineAt, stage);
        const response = await asaasRequest(`payments?${filter}&limit=100&offset=${offset}`);
        stage = index === 0 ? 'asaas_due_date_response_validation' : 'asaas_payment_date_payments';
        const page = z.object({ data: z.array(asaasPaymentSchema), hasMore: z.boolean() }).parse(response);
        stage = index === 0 ? 'asaas_due_date_payment_iteration' : 'asaas_payment_date_payments';
        for (const payment of page.data) {
          ensureReconciliationTime(deadlineAt, stage);
          if (!payment.subscription) continue;
          stage = index === 0 ? 'asaas_due_date_subscription_lookup' : 'asaas_payment_date_payments';
          const { data, error } = await runReconciliationQuery(billingDb(reconciliationClient).from('billing_subscriptions')
            .select('id').eq('asaas_subscription_id', payment.subscription)
            .eq('environment', getAsaasEnvironment()).maybeSingle(), deadlineAt, stage);
          if (error) throw new Error('Reconciliation read failed');
          if (data) {
            stage = index === 0 ? 'asaas_due_date_apply_payment' : 'asaas_payment_date_payments';
            ensureReconciliationTime(deadlineAt, stage);
            if (await applyVerifiedPayment(payment, undefined, deadlineAt, reconciliationClient)) processed++;
          }
        }
        if (!page.hasMore) break;
      }
    }

    // Disputes can finish long after their due date.
    stage = 'chargebacks';
    for (let offset = 0; ; offset += 100) {
      ensureReconciliationTime(deadlineAt, stage);
      const rows = await runReconciliationQuery(billingDb(reconciliationClient).from('billing_payments')
        .select('asaas_payment_id').in('status', ['CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE'])
        .order('id').range(offset, offset + 99), deadlineAt, stage);
      if (rows.error) throw new Error('Disputes read failed');
      for (const row of rows.data ?? []) {
        ensureReconciliationTime(deadlineAt, stage);
        await confirmAsaasPayment(row.asaas_payment_id, undefined, deadlineAt, reconciliationClient);
      }
      if ((rows.data?.length ?? 0) < 100) break;
    }

    return { status: 'completed' as const, processed, queued: queued.processed, queuedFailed: queued.failed };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    let stageAttached = false;
    try {
      Object.defineProperty(error, 'reconciliationStage', { value: stage, configurable: true });
      stageAttached = (error as Error & { reconciliationStage?: unknown }).reconciliationStage === stage;
    } catch { /* frozen runtime errors need a wrapper */ }
    if (stageAttached) throw error;

    // Preserve the original cause and safe request phase when the runtime error is frozen.
    const wrapped = new Error(error.message, { cause: error });
    const requestPhase = (error as Error & { asaasRequestPhase?: unknown }).asaasRequestPhase;
    if (requestPhase === 'prepare_request' || requestPhase === 'create_timeout_signal' || requestPhase === 'fetch') {
      Object.defineProperty(wrapped, 'asaasRequestPhase', { value: requestPhase, configurable: true });
    }
    Object.defineProperty(wrapped, 'reconciliationStage', { value: stage, configurable: true });
    throw wrapped;
  }
}
