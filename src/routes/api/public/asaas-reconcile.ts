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
    /^Reconciliation time budget exceeded$/i,
  ];

  const safeMessage = safeMessagePatterns.find((pattern) => pattern.test(message))?.exec(message)?.[0];
  const requestPhase = (error as Error & { asaasRequestPhase?: unknown }).asaasRequestPhase;
  const safeRequestPhases = ['prepare_request', 'create_timeout_signal', 'fetch'] as const;
  const errorRequestPhase = safeRequestPhases.find((candidate) => candidate === requestPhase);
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

  // Only expose allowlisted metadata. Never serialize the cause, message, stack or request.
  const cause = error.cause;
  const rawMessage = error.message;
  const safeFetchFailure = [
    [/\bfetch failed\b/i, 'fetch_failed'],
    [/\bnetwork\s*error\b/i, 'network_error'],
    [/\bname not resolved\b|\bgetaddrinfo\b/i, 'dns_resolution_failed'],
    [/\bcertificate\b|\bcert_\w+\b|\btls\b|\bssl\b/i, 'tls_handshake_failed'],
    [/\bconnect\s*timeout\b|\bconnection timed out\b/i, 'connect_timeout'],
    [/\bsocket\b|\bconnection reset\b/i, 'socket_error'],
    [/\bredirect\b/i, 'redirect_rejected'],
    [/\binvalid (?:url|argument)\b/i, 'invalid_fetch_argument'],
  ] as const;
  const fetchFailureCategory = safeFetchFailure.find(([pattern]) => pattern.test(rawMessage))?.[1];
  const causePresent = cause !== undefined;
  const causeKind = cause === undefined ? 'undefined'
    : cause === null ? 'null'
    : cause instanceof Error ? 'error'
    : typeof cause;
  const rawCauseType = cause instanceof Error ? cause.name : undefined;
  const safeCauseTypes = [
    'Error', 'TypeError', 'AbortError', 'TimeoutError',
    'ConnectTimeoutError', 'HeadersTimeoutError', 'SocketError',
  ] as const;
  const causeType = safeCauseTypes.find((type) => type === rawCauseType);
  const rawCode = cause && typeof cause === 'object' && 'code' in cause
    ? (cause as { code?: unknown }).code
    : undefined;
  const safeNetworkCodes = [
    'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN',
    'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET',
  ] as const;
  const networkCode = safeNetworkCodes.find((code) => code === rawCode);

  return {
    errorType: error.name,
    ...(safeMessage ? { errorMessage: safeMessage } : {}),
    ...(errorStage ? { errorStage } : {}),
    ...(errorRequestPhase ? { errorRequestPhase } : {}),
    ...(fetchFailureCategory ? { fetchFailureCategory } : {}),
    causePresent,
    causeKind,
    ...(causeType ? { causeType } : {}),
    ...(networkCode ? { networkCode } : {}),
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
