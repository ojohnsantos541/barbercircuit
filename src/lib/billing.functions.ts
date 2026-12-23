import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { requirePlatformAdmin } from './admin-middleware';
import { billingDb } from './billing-db';
import { assertCourtesyCanChangeWithoutAsaas, billingAccess, billingPlans, planSchema, safeAsaasUrl, validTaxId } from './billing-rules';
import { assertAsaasEnvironment, isAsaasBillingEnabled, isAsaasCustomerChoiceEnabled } from './asaas.server';

function requireAsaasBillingEnabled() {
  if (!isAsaasBillingEnabled()) {
    throw new Error('Cobranças Asaas estão desativadas neste ambiente.');
  }
}

export const getMyBilling = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: shop, error: shopError } = await context.supabase.from('barbershops').select('id,name,is_active').eq('owner_user_id', context.userId).maybeSingle();
  if (shopError || !shop) throw new Error('Cadastre sua barbearia para consultar a assinatura.');
  const db = billingDb(context.supabase);
  const { data: row, error } = await db.from('billing_subscriptions').select('*').eq('barbershop_id', shop.id).maybeSingle();
  if (error?.code === 'PGRST205' || error?.code === '42P01' || (!error && !row)) return { ready: false as const, subscription: null, access: null, payments: [], shopName: shop.name, billingEnabled: isAsaasBillingEnabled(), customerChoiceEnabled: isAsaasCustomerChoiceEnabled(), hasSavedBillingDocument: false };
  if (error || !row) throw new Error('Não foi possível consultar a assinatura.');
  const history = await db.from('billing_payments').select('*').eq('subscription_id', row.id).order('due_date', { ascending: false }).limit(20);
  if (history.error) throw new Error('Não foi possível consultar os pagamentos.');

  // Never hide the document field based only on a stored customer ID.
  // Confirm on the server that Asaas actually returns a usable CPF/CNPJ.
  let hasSavedBillingDocument = false;
  if (row.asaas_customer_id && isAsaasBillingEnabled()) {
    try {
      const { assertAsaasEnvironment, getAsaasCustomerTaxId } = await import('./asaas.server');
      assertAsaasEnvironment(row.environment);
      await getAsaasCustomerTaxId(row.asaas_customer_id);
      hasSavedBillingDocument = true;
    } catch {
      // Keep the input available when Asaas lookup fails or the document is absent.
    }
  }

  return { ready: true as const, subscription: row, access: billingAccess(row), payments: history.data ?? [], shopName: shop.name, billingEnabled: isAsaasBillingEnabled(), customerChoiceEnabled: isAsaasCustomerChoiceEnabled(), hasSavedBillingDocument };
});

async function ownedBilling(context: { supabase: Parameters<typeof billingDb>[0]; userId: string }) {
  const shop = await context.supabase.from('barbershops').select('id,name,is_active').eq('owner_user_id',context.userId).maybeSingle();
  if (shop.error || !shop.data?.is_active) throw new Error('Barbearia indisponível para cobrança.');
  const row = await billingDb(context.supabase).from('billing_subscriptions').select('*').eq('barbershop_id',shop.data.id).maybeSingle();
  if (row.error || !row.data) throw new Error('A estrutura de assinaturas ainda aguarda implantação autorizada.');
  return { shop: shop.data, row: row.data };
}

export const createMyCustomerChoiceSubscription = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    plan: planSchema,
    cpfCnpj: z.string().max(20).optional().transform((value) => value?.replace(/\D/g, '') ?? '').refine((value) => !value || validTaxId(value), 'Informe um CPF ou CNPJ válido.'),
  }).parse(input))
  .handler(async ({ data, context }) => {
    requireAsaasBillingEnabled();
    if (!isAsaasCustomerChoiceEnabled()) throw new Error('A escolha de pagamento pelo Asaas ainda não foi liberada.');
    const { shop, row } = await ownedBilling(context);
    assertAsaasEnvironment(row.environment);
    if (billingAccess(row) === 'courtesy') throw new Error('Sua barbearia possui cortesia; nenhuma cobrança será criada.');
    if (billingAccess(row) === 'paid') throw new Error('Sua assinatura já está ativa.');
    if (row.asaas_payment_link_id) throw new Error('Existe um checkout antigo vinculado a esta assinatura. Solicite o cancelamento e a conferência antes de iniciar outro.');

    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { asaasRequest, asaasSubscriptionSchema, listAsaasPayments, getAsaasCustomerTaxId } = await import('./asaas.server');
    const db = billingDb(supabaseAdmin);
    // Keep the creation lease on provider errors/timeouts. A retry must first
    // recover the provider subscription by externalReference instead of creating
    // another subscription after an ambiguous response.
    const claimed = await db.rpc('claim_billing_creation', { p_id: row.id });
    if (claimed.error || !claimed.data) throw new Error('Uma solicitação está em andamento. Aguarde dois minutos antes de tentar novamente.');
    const savedPlan = await db.from('billing_subscriptions').update({ plan: data.plan, status: 'pending' }).eq('id', row.id);
    if (savedPlan.error) throw new Error('Não foi possível preparar a assinatura.');

    const remoteSubscriptions = z.object({ data: z.array(asaasSubscriptionSchema) }).parse(
      await asaasRequest(`subscriptions?externalReference=${encodeURIComponent(row.id)}&limit=100`),
    ).data.filter((item) => item.status !== 'INACTIVE' && item.status !== 'DELETED');
    if (remoteSubscriptions.length > 1) throw new Error('Mais de uma assinatura ativa foi localizada. Solicite a conferência ao administrador.');
    let subscription = remoteSubscriptions[0];
    if (row.asaas_subscription_id && subscription && row.asaas_subscription_id !== subscription.id) {
      throw new Error('A assinatura local e a assinatura do Asaas não correspondem. Solicite uma conferência ao suporte.');
    }
    if (row.asaas_subscription_id && !subscription) {
      const previous = asaasSubscriptionSchema.parse(await asaasRequest(`subscriptions/${encodeURIComponent(row.asaas_subscription_id)}`));
      if (previous.status !== 'INACTIVE' && previous.status !== 'DELETED') subscription = previous;
      else throw new Error('A assinatura anterior está encerrada. Solicite a conferência antes de iniciar outra contratação.');
    }

    if (subscription && (
      subscription.externalReference !== row.id
      || subscription.billingType !== 'UNDEFINED'
      || subscription.value !== billingPlans[data.plan].cents / 100
      || subscription.cycle !== billingPlans[data.plan].cycle
    )) {
      throw new Error('Foi encontrada uma assinatura anterior com configuração diferente. Solicite a conferência antes de continuar.');
    }

    let customerId = subscription?.customer ?? row.asaas_customer_id;
    if (subscription && row.asaas_customer_id && subscription.customer && row.asaas_customer_id !== subscription.customer) {
      throw new Error('O cliente da assinatura no Asaas não corresponde ao cadastro local. Solicite uma conferência ao suporte.');
    }
    if (!subscription) {
      if (!customerId) {
        if (!validTaxId(data.cpfCnpj)) throw new Error('Informe o CPF/CNPJ do titular na primeira contratação.');
        const customers = z.object({ data: z.array(z.object({ id: z.string().startsWith('cus_') })) }).parse(
          await asaasRequest(`customers?cpfCnpj=${encodeURIComponent(data.cpfCnpj)}&limit=1`),
        );
        customerId = customers.data[0]?.id ?? null;
        if (!customerId) {
          const user = await context.supabase.auth.getUser();
          if (user.error || !user.data.user?.email) throw new Error('Não foi possível conferir seu e-mail.');
          customerId = z.object({ id: z.string().startsWith('cus_') }).parse(await asaasRequest('customers', 'POST', {
            name: shop.name, cpfCnpj: data.cpfCnpj, email: user.data.user.email, notificationDisabled: false,
          })).id;
        }
        const customerSave = await db.from('billing_subscriptions').update({ asaas_customer_id: customerId }).eq('id', row.id);
        if (customerSave.error) throw new Error('Não foi possível registrar o cliente de cobrança.');
      }
      const registeredTaxId = await getAsaasCustomerTaxId(customerId);
      if (data.cpfCnpj && data.cpfCnpj !== registeredTaxId) throw new Error('O CPF/CNPJ informado não corresponde ao titular cadastrado no Asaas.');
      await asaasRequest(`customers/${encodeURIComponent(customerId)}`, 'PUT', { notificationDisabled: false });
      // Give the customer a full day to review the hosted invoice before its first due date.
      const saoPauloToday = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());
      const dueDate = new Date(`${saoPauloToday}T12:00:00-03:00`);
      dueDate.setUTCDate(dueDate.getUTCDate() + 1);
      const nextDueDate = dueDate.toISOString().slice(0, 10);
      subscription = asaasSubscriptionSchema.parse(await asaasRequest('subscriptions', 'POST', {
        customer: customerId,
        billingType: 'UNDEFINED',
        value: billingPlans[data.plan].cents / 100,
        nextDueDate,
        cycle: billingPlans[data.plan].cycle,
        pixAutomaticAuthorizationMode: 'DISABLED',
        description: `BarberCircuit — Plano ${billingPlans[data.plan].label}`,
        externalReference: row.id,
      }, 60000));
    } else {
      if (!customerId) throw new Error('Não foi possível identificar o titular da assinatura no Asaas. Solicite uma conferência ao suporte.');
      const registeredTaxId = await getAsaasCustomerTaxId(customerId);
      if (data.cpfCnpj && data.cpfCnpj !== registeredTaxId) throw new Error('O CPF/CNPJ informado não corresponde ao titular cadastrado no Asaas.');
    }

    const saved = await db.from('billing_subscriptions')
      .update({ asaas_subscription_id: subscription.id, creation_started_at: null })
      .eq('id', row.id)
      .or(`courtesy.eq.false,courtesy_until.lte.${new Date().toISOString()}`)
      .select('id').maybeSingle();
    if (saved.error || !saved.data) {
      try {
        for (const pending of await listAsaasPayments(subscription.id)) {
          if (['PENDING', 'OVERDUE'].includes(pending.status)) {
            await asaasRequest(`payments/${encodeURIComponent(pending.id)}`, 'DELETE');
          }
        }
        await asaasRequest(`subscriptions/${encodeURIComponent(subscription.id)}`, 'DELETE');
      } catch {
        console.error('[Asaas] Could not cancel customer-choice subscription after local billing state changed.');
        throw new Error('A situação da assinatura mudou durante a contratação e o cancelamento automático no Asaas falhou. Contate o suporte.');
      }
      await db.from('billing_subscriptions').update({ asaas_subscription_id: null, creation_started_at: null }).eq('id', row.id);
      if (saved.error) throw new Error('Não foi possível salvar a assinatura; a cobrança foi cancelada no Asaas.');
      return { created: false, courtesy: true as const };
    }

    const payments = await listAsaasPayments(subscription.id);
    const { applyVerifiedPayment } = await import('./billing.server');
    for (const payment of payments) await applyVerifiedPayment(payment);
    const firstPending = payments
      .filter((payment) => ['PENDING', 'OVERDUE'].includes(payment.status))
      .sort((left, right) => left.dueDate.localeCompare(right.dueDate))[0];
    return { created: true, invoiceUrl: firstPending ? safeAsaasUrl(firstPending.invoiceUrl) : null };
  });

export const createMyPixSubscription = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ plan: planSchema, cpfCnpj: z.string().max(20).optional().transform(s=>s?.replace(/\D/g,'') ?? '').refine(s=>!s || validTaxId(s),'Informe um CPF ou CNPJ válido.') }).parse(input))
  .handler(async ({ data, context }) => {
    requireAsaasBillingEnabled();
    const { shop, row } = await ownedBilling(context);
    assertAsaasEnvironment(row.environment);
    if (billingAccess(row) === 'courtesy') throw new Error('Sua barbearia possui cortesia; nenhuma cobrança será criada.');
    if (row.asaas_payment_link_id) throw new Error('Existe um checkout anterior vinculado a esta assinatura. Solicite a conferência antes de iniciar outra cobrança.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { asaasRequest, asaasSubscriptionSchema, listAsaasPayments, getAsaasCustomerTaxId } = await import('./asaas.server');
    const db = billingDb(supabaseAdmin);
    if (row.asaas_subscription_id) {
      const previous = asaasSubscriptionSchema.parse(await asaasRequest(`subscriptions/${encodeURIComponent(row.asaas_subscription_id)}`));
      if (previous.status !== 'INACTIVE' && previous.status !== 'DELETED') {
        throw new Error('Já existe uma assinatura ativa. Confira o pagamento antes de iniciar outra.');
      }
      const cleared = await db.from('billing_subscriptions').update({
        asaas_subscription_id: null,
        ...(row.status === 'disputed' ? {} : { status: 'cancelled' }),
      }).eq('id', row.id).eq('asaas_subscription_id', row.asaas_subscription_id);
      if (cleared.error) throw new Error('Não foi possível liberar uma nova assinatura após o cancelamento anterior.');
    }
    const claimed = await db.rpc('claim_billing_creation',{ p_id: row.id });
    if (claimed.error || !claimed.data) throw new Error('Uma solicitação está em andamento. Aguarde dois minutos antes de conferir novamente.');
    // Retain the lease after errors: ambiguous timeouts must be reconciled, never blindly retried.
    const savedPlan = await db.from('billing_subscriptions').update({ plan:data.plan, status:'pending' }).eq('id',row.id);
    if (savedPlan.error) throw new Error('Não foi possível preparar a assinatura.');
    const remoteSubscriptions = z.object({ data:z.array(asaasSubscriptionSchema) }).parse(await asaasRequest(`subscriptions?externalReference=${row.id}&limit=100`)).data;
    const existing = remoteSubscriptions.filter(item => item.status !== 'INACTIVE' && item.status !== 'DELETED');
    if (existing.length>1) throw new Error('Mais de uma assinatura ativa foi localizada. Solicite a conferência ao administrador.');
    let subscription = existing[0];
    let customerId = subscription?.customer ?? row.asaas_customer_id;
    if (subscription && row.asaas_customer_id && subscription.customer && row.asaas_customer_id !== subscription.customer) {
      throw new Error('O cliente da assinatura no Asaas não corresponde ao cadastro local. Solicite uma conferência ao suporte.');
    }
    if (!subscription) {
      // Pix cannot be displayed without an Asaas Pix key; fail before creating a charge.
      const pixKeys = z.object({ data:z.array(z.unknown()) }).parse(await asaasRequest('pix/addressKeys?status=ACTIVE&limit=1'));
      if (!pixKeys.data.length) throw new Error('Cadastre uma chave Pix na conta Asaas antes de gerar cobranças.');
      if (!customerId) {
        if (!validTaxId(data.cpfCnpj)) throw new Error('Informe o CPF/CNPJ do titular na primeira contratação.');
        const customers = z.object({ data:z.array(z.object({ id:z.string().startsWith('cus_') })) }).parse(await asaasRequest(`customers?cpfCnpj=${data.cpfCnpj}&limit=1`));
        customerId = customers.data[0]?.id ?? null;
        if (!customerId) {
          const user = await context.supabase.auth.getUser();
          if (user.error || !user.data.user?.email) throw new Error('Não foi possível conferir seu e-mail.');
          customerId = z.object({ id:z.string().startsWith('cus_') }).parse(await asaasRequest('customers','POST',{ name:shop.name,cpfCnpj:data.cpfCnpj,email:user.data.user.email,notificationDisabled:false })).id;
        }
        const customerSave = await db.from('billing_subscriptions').update({ asaas_customer_id:customerId }).eq('id',row.id);
        if (customerSave.error) throw new Error('Não foi possível registrar o cliente de cobrança.');
      }
      const registeredTaxId = await getAsaasCustomerTaxId(customerId);
      if (data.cpfCnpj && data.cpfCnpj !== registeredTaxId) throw new Error('O CPF/CNPJ informado não corresponde ao titular cadastrado no Asaas.');
      await asaasRequest(`customers/${encodeURIComponent(customerId)}`,'PUT',{notificationDisabled:false});
      const dueDate = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      subscription = asaasSubscriptionSchema.parse(await asaasRequest('subscriptions','POST',{
        customer:customerId,billingType:'PIX',value:billingPlans[data.plan].cents/100,nextDueDate:dueDate,cycle:billingPlans[data.plan].cycle,
        pixAutomaticAuthorizationMode:'DISABLED',
        description:`BarberCircuit — Plano ${billingPlans[data.plan].label}`,externalReference:row.id,
      }));
    } else {
      if (!customerId) throw new Error('Não foi possível identificar o titular da assinatura no Asaas. Solicite uma conferência ao suporte.');
      const registeredTaxId = await getAsaasCustomerTaxId(customerId);
      if (data.cpfCnpj && data.cpfCnpj !== registeredTaxId) throw new Error('O CPF/CNPJ informado não corresponde ao titular cadastrado no Asaas.');
    }
    const saved = await db.from('billing_subscriptions')
      .update({asaas_subscription_id:subscription.id,creation_started_at:null})
      .eq('id',row.id)
      .or(`courtesy.eq.false,courtesy_until.lte.${new Date().toISOString()}`)
      .select('id').maybeSingle();
    if (saved.error || !saved.data) {
      try {
        // A courtesy may have been granted while Asaas was creating the subscription.
        // Cancel both future renewals and any unpaid Pix invoice before returning.
        for (const pending of await listAsaasPayments(subscription.id)) {
          if (['PENDING','OVERDUE'].includes(pending.status)) {
            await asaasRequest(`payments/${encodeURIComponent(pending.id)}`,'DELETE');
          }
        }
        await asaasRequest(`subscriptions/${encodeURIComponent(subscription.id)}`,'DELETE');
      } catch {
        console.error('[Asaas] Could not cancel subscription after billing state changed', subscription.id);
        throw new Error('A cortesia foi concedida durante a criação, mas o cancelamento automático no Asaas falhou. Suspenda essa assinatura e contate o suporte.');
      }
      await db.from('billing_subscriptions').update({asaas_subscription_id:null,creation_started_at:null}).eq('id',row.id);
      if (saved.error) throw new Error('Não foi possível salvar a assinatura; a cobrança foi cancelada no Asaas. Atualize a página antes de tentar novamente.');
      return {created:false,courtesy:true};
    }
    const payments = await listAsaasPayments(subscription.id);
    const { applyVerifiedPayment } = await import('./billing.server');
    for (const payment of payments) await applyVerifiedPayment(payment);
    return { created:true };
  });

export const checkMyBilling = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context})=>{
  requireAsaasBillingEnabled();
  const { row } = await ownedBilling(context);
  assertAsaasEnvironment(row.environment);
  if (!row.asaas_subscription_id) return { checked:false };
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const db = billingDb(supabaseAdmin);
  const check = await db.from('billing_subscriptions').update({last_checked_at:new Date().toISOString()}).eq('id',row.id)
    .or(`last_checked_at.is.null,last_checked_at.lt.${new Date(Date.now()-20000).toISOString()}`).select('id');
  if (check.error) throw new Error('Não foi possível conferir o pagamento.');
  if (!check.data?.length) return {checked:false};
  const { listAsaasPayments } = await import('./asaas.server');
  const { applyVerifiedPayment } = await import('./billing.server');
  for (const payment of await listAsaasPayments(row.asaas_subscription_id)) await applyVerifiedPayment(payment);
  return {checked:true};
});

export const getMyPixCode = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>z.object({paymentId:z.string().startsWith('pay_').max(100)}).parse(input))
  .handler(async ({context,data})=>{
    requireAsaasBillingEnabled();
    const {row}=await ownedBilling(context);
    assertAsaasEnvironment(row.environment);
    const payment=await billingDb(context.supabase).from('billing_payments').select('id,status').eq('subscription_id',row.id).eq('asaas_payment_id',data.paymentId).maybeSingle();
    if (payment.error || !payment.data || !['PENDING','OVERDUE'].includes(payment.data.status)) throw new Error('Pagamento Pix indisponível.');
    const {asaasRequest}=await import('./asaas.server');
    return z.object({payload:z.string().max(20000),encodedImage:z.string().regex(/^[A-Za-z0-9+/=]+$/).max(300000),expirationDate:z.string().optional()}).parse(await asaasRequest(`payments/${data.paymentId}/pixQrCode`));
  });

export const cancelMyRenewal = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context})=>{
  requireAsaasBillingEnabled();
  const {row}=await ownedBilling(context);
  assertAsaasEnvironment(row.environment);
  if (!row.asaas_subscription_id && !row.asaas_payment_link_id) return {cancelled:true};
  const {asaasRequest}=await import('./asaas.server');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const db=billingDb(supabaseAdmin);

  // Archive the association before retiring the provider link. This preserves
  // safe reconciliation for delayed events from the cancelled checkout.
  if (row.asaas_payment_link_id) {
    const archived=await db.from('billing_payment_link_history').upsert({
      asaas_payment_link_id:row.asaas_payment_link_id,
      external_reference_id:row.id,
      subscription_id:row.id,
      environment:row.environment,
      asaas_subscription_id:row.asaas_subscription_id,
    },{onConflict:'asaas_payment_link_id',ignoreDuplicates:true});
    if(archived.error) throw new Error('Não foi possível preservar o histórico do link. O cancelamento não foi iniciado.');
  }

  // Asaas DELETE is not assumed to be idempotent. Read first so a retry after
  // a successful DELETE with a lost response can recognize the resource is gone.
  const deleteIfPresent = async (path: string) => {
    try {
      await asaasRequest(path);
    } catch (error) {
      if (error instanceof Error && /\(404,/.test(error.message)) return;
      throw error;
    }
    await asaasRequest(path,'DELETE');
  };

  if (row.asaas_subscription_id && row.status!=='cancelled') {
    // Deleting a subscription also removes its pending and overdue payments.
    await deleteIfPresent(`subscriptions/${encodeURIComponent(row.asaas_subscription_id)}`);
  }
  if (row.asaas_payment_link_id) {
    await deleteIfPresent(`paymentLinks/${encodeURIComponent(row.asaas_payment_link_id)}`);
  }
  const result=await db.from('billing_subscriptions').update({
    status:'cancelled',
    asaas_payment_link_id:null,
    asaas_subscription_id:null,
  }).eq('id',row.id);
  if(result.error) throw new Error('A renovação foi cancelada no Asaas, mas não foi possível atualizar o registro local. Solicite uma conferência.');
  return {cancelled:true};
});

export const getAdminBillingMetrics = createServerFn({ method: 'GET' })
  .middleware([requirePlatformAdmin])
  .inputValidator((input: unknown) => z.object({ plan: planSchema.nullable().optional() }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const result = await billingDb(supabaseAdmin).rpc('get_admin_billing_metrics', {
      p_plan: data.plan ?? null,
    });
    if (result.error) throw new Error('Não foi possível carregar os indicadores de cobrança.');
    const metrics = result.data?.[0];
    if (!metrics) throw new Error('Os indicadores de cobrança não estão disponíveis.');
    return metrics;
  });

export const getAdminBilling = createServerFn({method:'GET'}).middleware([requirePlatformAdmin])
  .inputValidator((input:unknown)=>z.object({page:z.number().int().min(1).default(1)}).parse(input))
  .handler(async ({data})=>{
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const db=billingDb(supabaseAdmin);
    const result=await db.from('billing_subscriptions').select('*',{count:'exact'}).order('created_at',{ascending:false}).range((data.page-1)*20,data.page*20-1);
    if (result.error?.code==='PGRST205'||result.error?.code==='42P01') return {ready:false,rows:[],total:0};
    if(result.error) throw new Error('Não foi possível consultar as assinaturas.');
    const ids=(result.data??[]).map(r=>r.barbershop_id);
    const shops=ids.length?await supabaseAdmin.from('barbershops').select('id,name').in('id',ids):{data:[],error:null};
    if(shops.error) throw new Error('Não foi possível consultar as barbearias.');
    return {ready:true,rows:(result.data??[]).map(r=>({...r,shopName:shops.data?.find(s=>s.id===r.barbershop_id)?.name??'Barbearia'})),total:result.count??0};
  });

export const getAdminBillingPayments = createServerFn({method:'GET'}).middleware([requirePlatformAdmin])
  .inputValidator((input:unknown)=>z.object({subscriptionId:z.string().uuid(),page:z.number().int().min(1).default(1)}).parse(input))
  .handler(async ({data})=>{
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const result=await billingDb(supabaseAdmin).from('billing_payments')
      .select('id,value_cents,due_date,status,invoice_url,coverage_until,created_at',{count:'exact'})
      .eq('subscription_id',data.subscriptionId).order('due_date',{ascending:false})
      .range((data.page-1)*10,data.page*10-1);
    if(result.error) throw new Error('Não foi possível consultar o histórico de pagamentos.');
    return {rows:(result.data??[]).map(payment=>({...payment,invoice_url:safeAsaasUrl(payment.invoice_url)})),total:result.count??0};
  });

export const setAdminCourtesy = createServerFn({method:'POST'}).middleware([requirePlatformAdmin])
  .inputValidator((input:unknown)=>z.object({subscriptionId:z.string().uuid(),enabled:z.boolean(),until:z.string().datetime().nullable(),reason:z.string().trim().min(3).max(300)}).parse(input))
  .handler(async ({context,data})=>{
    const billingEnabled = isAsaasBillingEnabled();
    if(data.enabled&&data.until&&Date.parse(data.until)<=Date.now()) throw new Error('A cortesia deve terminar em uma data futura.');
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const db=billingDb(supabaseAdmin);
    const result=await db.from('billing_subscriptions').select('*').eq('id',data.subscriptionId).maybeSingle();
    if(result.error||!result.data) throw new Error('Assinatura não encontrada.');
    const row=result.data;
    if (billingEnabled) assertAsaasEnvironment(row.environment);
    else assertCourtesyCanChangeWithoutAsaas(row);
    if(row.creation_started_at && Date.parse(row.creation_started_at) > Date.now() - 120_000) {
      throw new Error('Existe uma assinatura em preparação neste momento. Aguarde até dois minutos e tente conceder a cortesia novamente.');
    }
    let cancelledRemoteSubscription = false;
    if(billingEnabled && data.enabled && (row.asaas_subscription_id || row.creation_started_at)) {
      const {asaasRequest,asaasSubscriptionSchema,listAsaasPayments}=await import('./asaas.server');
      const remote = z.object({data:z.array(asaasSubscriptionSchema)}).parse(
        await asaasRequest(`subscriptions?externalReference=${encodeURIComponent(row.id)}&limit=100`)
      ).data;
      const candidates = [...remote];
      if(row.asaas_subscription_id && !candidates.some(item=>item.id===row.asaas_subscription_id)) {
        candidates.push(asaasSubscriptionSchema.parse(
          await asaasRequest(`subscriptions/${encodeURIComponent(row.asaas_subscription_id)}`)
        ));
      }
      const active = candidates.filter(item=>item.status!=='INACTIVE' && item.status!=='DELETED');
      for(const subscription of active) {
        for(const payment of await listAsaasPayments(subscription.id)) {
          if(['PENDING','OVERDUE'].includes(payment.status)) {
            await asaasRequest(`payments/${encodeURIComponent(payment.id)}`,'DELETE');
          }
        }
        await asaasRequest(`subscriptions/${encodeURIComponent(subscription.id)}`,'DELETE');
      }
      cancelledRemoteSubscription = active.length>0;
    }
    const saved=await db.from('billing_subscriptions').update({
      courtesy:data.enabled,
      courtesy_until:data.enabled?data.until:null,
      courtesy_reason:data.reason,
      courtesy_by:context.adminUserId,
      ...(data.enabled && billingEnabled ? {
        creation_started_at:null,
        ...(row.asaas_subscription_id || cancelledRemoteSubscription
          ? {asaas_subscription_id:null,...(row.status==='disputed'?{}:{status:'cancelled'})}
          : {})
      } : {})
    }).eq('id',row.id);
    if(saved.error) throw new Error('Não foi possível registrar a cortesia.');
    return {saved:true};
  });
