import { createFileRoute } from '@tanstack/react-router';

function safeErrorDetails(error: unknown) {
  if (!(error instanceof Error)) return { errorType: 'UnknownError' };

  const message = error.message;
  const safeMessagePatterns = [
    /^Asaas recusou a solicitação \(\d{3}, [A-Z0-9_]+\)\./,
    /^Configure ASAAS_ENVIRONMENT como sandbox ou production no servidor\.$/,
    /^A chave ASAAS_API_KEY não está configurada no servidor\.$/,
    /^Cobranças Asaas estão desativadas neste ambiente\.$/,
    /^Não foi possível [\p{L} ]+\.$/u,
    /^Could not [a-z ]+$/i,
    /^Reconciliation [a-z ]+ failed$/i,
    /^Disputes [a-z ]+ failed$/i,
  ];

  const safeMessage = safeMessagePatterns.find((pattern) => pattern.test(message))?.exec(message)?.[0];
  const stage = (error as Error & { reconciliationStage?: unknown }).reconciliationStage;
  const safeStages = [
    'webhook_inbox',
    'asaas_due_date_payments',
    'asaas_due_date_request',
    'asaas_due_date_response_validation',
    'asaas_due_date_payment_iteration',
    'asaas_due_date_subscription_lookup',
    'asaas_due_date_apply_payment',
    'asaas_payment_date_payments',
    'chargebacks',
  ] as const;
  const errorStage = safeStages.find((candidate) => candidate === stage);

  return {
    errorType: error.name,
    ...(safeMessage ? { errorMessage: safeMessage } : {}),
    ...(errorStage ? { errorStage } : {}),
  };
}

export const Route = createFileRoute('/api/public/asaas-reconcile')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { secureTokenEqual, reconcileAsaasBilling } = await import('@/lib/billing.server');
        const cronSecret = process.env['ASAAS_CRON_SECRET'] ?? process.env['LOVABLE_CRON_SECRET'];
        if (!secureTokenEqual(request.headers.get('authorization'), cronSecret ? `Bearer ${cronSecret}` : undefined)) {
          return new Response('Unauthorized', { status: 401 });
        }

        try {
          return Response.json(await reconcileAsaasBilling());
        } catch (error) {
          // Expose only allowlisted diagnostic metadata; never serialize provider payloads or request data.
          const details = safeErrorDetails(error);
          console.error('[Asaas reconciliation] Failed', details);
          return Response.json({ error: 'reconciliation_failed', ...details }, { status: 500 });
        }
      },
    },
  },
});
