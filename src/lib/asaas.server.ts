import { z } from 'zod';

const paymentSchema = z.object({
  id: z.string().startsWith('pay_'), subscription: z.string().nullable().optional(), paymentLink: z.string().nullable().optional(), externalReference: z.string().nullable().optional(),
  status: z.string(), value: z.number(), originalValue: z.number().nullable().optional(), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), invoiceUrl: z.string().nullable().optional(),
});
export type AsaasPayment = z.infer<typeof paymentSchema>;
export const asaasPaymentSchema = paymentSchema;
export const asaasSubscriptionSchema = z.object({ id: z.string().startsWith('sub_'), externalReference: z.string().nullable().optional(), status: z.string().optional(), customer: z.string().optional(), billingType: z.enum(['UNDEFINED', 'PIX', 'BOLETO', 'CREDIT_CARD']).optional(), value: z.number().optional(), cycle: z.string().optional() });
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

// Customer-choice checkout stays disabled until the merchant account and production settings are explicitly validated.
export function isAsaasCustomerChoiceEnabled() {
  return isAsaasBillingEnabled() && process.env['ASAAS_CUSTOMER_CHOICE_ENABLED'] === 'true';
}

export const asaasPaymentLinkSchema = z.object({
  id: z.string().min(1).max(100),
  url: z.string().url().max(2000),
  active: z.boolean().optional(),
  billingType: z.enum(['PIX', 'BOLETO', 'CREDIT_CARD', 'UNDEFINED']).optional(),
  chargeType: z.enum(['DETACHED', 'RECURRENT', 'INSTALLMENT']).optional(),
  subscriptionCycle: z.string().optional(),
  externalReference: z.string().nullable().optional(),
  value: z.number().nullable().optional(),
});

export async function asaasRequest(path: string, method = 'GET', body?: unknown, timeoutMs = 20000) {
  if (!isAsaasBillingEnabled()) {
    throw new Error('Cobranças Asaas estão desativadas neste ambiente.');
  }
  const configuredApiKey = process.env['ASAAS_API_KEY'];
  if (!configuredApiKey) throw new Error('A chave ASAAS_API_KEY não está configurada no servidor.');
  // Environment managers sometimes preserve a trailing newline when secrets are pasted.
  // Normalize surrounding whitespace, but reject control characters rather than letting
  // fetch fail later with an opaque TypeError while constructing the request headers.
  const apiKey = configuredApiKey.trim();
  if (!apiKey) throw new Error('A chave ASAAS_API_KEY não está configurada corretamente no servidor.');
  if ([...apiKey].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  })) {
    throw new Error('A chave ASAAS_API_KEY contém caracteres de controle inválidos.');
  }
  const normalizedPath = path.replace(/^\/+/, '');
  const apiBaseUrl = getAsaasApiBaseUrl();
  let response: Response;
  let requestPhase = 'prepare_request';
  let fallbackTimeout: ReturnType<typeof setTimeout> | undefined;
  try {
    requestPhase = 'create_timeout_signal';
    // Some hosted runtimes do not implement AbortSignal.timeout. Do not let
    // that optional API prevent the Asaas request from being sent.
    let timeoutSignal: AbortSignal | undefined;
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      timeoutSignal = AbortSignal.timeout(timeoutMs);
    } else {
      // Keep the request bounded even in runtimes without AbortSignal.timeout.
      const controller = new AbortController();
      timeoutSignal = controller.signal;
      fallbackTimeout = setTimeout(() => controller.abort(), timeoutMs);
    }
    // Asaas requires User-Agent for root accounts created on or after 2024-06-13.
    // Keep network diagnostics strictly allowlisted; never log request details or provider data.
    requestPhase = 'fetch';
    response = await fetch(`${apiBaseUrl}/${normalizedPath}`, {
      method,
      headers: {
        access_token: apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'BarberCircuit/1.0',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(timeoutSignal ? { signal: timeoutSignal } : {}),
      cache: 'no-store',
      redirect: 'manual',
    });
  } catch (error) {
    if (fallbackTimeout !== undefined) clearTimeout(fallbackTimeout);
    const cause = error instanceof Error ? error.cause : undefined;
    // Classify only known, non-sensitive runtime messages. Never log raw messages,
    // URLs, headers, request options, or provider response data.
    const rawMessage = error instanceof Error ? error.message : '';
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
    let phaseAttached = false;
    if (error instanceof Error) {
      try {
        Object.defineProperty(error, 'asaasRequestPhase', { value: requestPhase, configurable: true });
        phaseAttached = (error as Error & { asaasRequestPhase?: unknown }).asaasRequestPhase === requestPhase;
      } catch { /* use a wrapper below when the runtime error is not extensible */ }
    }
    let wrappedError: Error | undefined;
    if (!phaseAttached) {
      // Some runtime-provided fetch errors are non-extensible. Preserve the original
      // error as cause while attaching safe phase metadata to an extensible wrapper.
      wrappedError = new Error('Asaas network request failed', { cause: error });
      Object.defineProperty(wrappedError, 'asaasRequestPhase', { value: requestPhase, configurable: true });
    }
    const causePresent = cause !== undefined;
    const causeKind = cause === undefined ? 'undefined'
      : cause === null ? 'null'
      : cause instanceof Error ? 'error'
      : typeof cause;
    const rawCode = cause && typeof cause === 'object' && 'code' in cause
      ? (cause as { code?: unknown }).code
      : undefined;
    const safeNetworkCodes = [
      'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN',
      'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT',
      'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET',
    ] as const;
    const networkCode = safeNetworkCodes.find((code) => code === rawCode);
    const safeCauseTypes = [
      'Error', 'TypeError', 'AbortError', 'TimeoutError',
      'ConnectTimeoutError', 'HeadersTimeoutError', 'SocketError',
    ] as const;
    const rawCauseType = cause instanceof Error ? cause.name : undefined;
    const causeType = safeCauseTypes.find((type) => type === rawCauseType);
    console.error('[Asaas network request failed]', {
      errorType: error instanceof Error ? error.name : 'UnknownError',
      causePresent,
      causeKind,
      ...(fetchFailureCategory ? { fetchFailureCategory } : {}),
      ...(causeType ? { causeType } : {}),
      ...(networkCode ? { networkCode } : {}),
      abortSignalTimeoutAvailable: typeof AbortSignal.timeout === 'function',
    });
    throw wrappedError ?? error;
  }
  try {
    // Never follow provider redirects: that could send authenticated requests to another host.
    // In manual mode we can safely record only the status and hostname, never the full Location URL.
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get('location');
      let redirectHost: string | undefined;
      if (location) {
        try { redirectHost = new URL(location, apiBaseUrl).hostname; } catch { /* omit malformed redirect target */ }
      }
      console.error('[Asaas redirect rejected]', {
        redirectStatus: response.status,
        ...(redirectHost ? { redirectHost } : {}),
      });
      throw new Error('Asaas request returned an unexpected redirect.');
    }
    if (!response.ok) {
      const text = await response.text();
      // Provider bodies may contain buyer information: retain status/code, not raw PII.
      let code = 'UNKNOWN';
      try { const parsed = z.object({ errors: z.array(z.object({ code: z.string() })) }).safeParse(JSON.parse(text)); if (parsed.success) code = parsed.data.errors[0]?.code ?? code; } catch { /* non-JSON gateway response */ }
      console.error('[Asaas]', response.status, code);
      throw new Error(`Asaas recusou a solicitação (${response.status}, ${code}). Verifique a configuração da conta ou tente novamente.`);
    }
    return await response.json() as unknown;
  } finally {
    // Keep the fallback abort active through body consumption/validation, not just until headers arrive.
    if (fallbackTimeout !== undefined) clearTimeout(fallbackTimeout);
  }
}
export async function listAsaasPayments(subscriptionId: string) {
  const payments: AsaasPayment[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = z.object({ data: z.array(paymentSchema), hasMore: z.boolean() }).parse(
      await asaasRequest(`subscriptions/${encodeURIComponent(subscriptionId)}/payments?limit=100&offset=${offset}`),
    );
    payments.push(...page.data);
    if (!page.hasMore) return payments;
  }
}
/**
 * Fail closed when a stored Asaas customer is reused: the provider record must
 * expose the same CPF/CNPJ submitted for this checkout.
 */
export async function getAsaasCustomerTaxId(customerId: string): Promise<string | null> {
  const customer = z.object({
    id: z.string().startsWith('cus_'),
    cpfCnpj: z.string().nullable().optional(),
  }).parse(await asaasRequest(`customers/${encodeURIComponent(customerId)}`));
  const taxId = customer.cpfCnpj?.replace(/\D/g, '') ?? '';
  return taxId || null;
}

export const ASAAS_CUSTOMER_DOCUMENT_REQUIRED = 'ASAAS_CUSTOMER_DOCUMENT_REQUIRED';

export async function ensureAsaasCustomerTaxId(customerId: string, expectedTaxId: string) {
  const normalizedExpectedTaxId = expectedTaxId.replace(/\D/g, '');
  const actualTaxId = await getAsaasCustomerTaxId(customerId);

  if (!actualTaxId) {
    if (!normalizedExpectedTaxId) {
      throw new Error(`${ASAAS_CUSTOMER_DOCUMENT_REQUIRED}: O cadastro do titular no Asaas não possui CPF/CNPJ.`);
    }
    // Only fill a document confirmed to be absent. If the lookup itself fails,
    // getAsaasCustomerTaxId throws and this update is never attempted.
    await asaasRequest(`customers/${encodeURIComponent(customerId)}`, 'PUT', { cpfCnpj: normalizedExpectedTaxId });
    const updatedTaxId = await getAsaasCustomerTaxId(customerId);
    if (updatedTaxId !== normalizedExpectedTaxId) {
      throw new Error('Não foi possível confirmar o CPF/CNPJ atualizado no Asaas. Solicite uma conferência antes de continuar.');
    }
    return;
  }

  if (normalizedExpectedTaxId && actualTaxId !== normalizedExpectedTaxId) {
    // Update the existing payer record instead of creating a duplicate or blocking
    // the checkout. Asaas keeps the customer ID; already-issued payments remain unchanged.
    await asaasRequest(`customers/${encodeURIComponent(customerId)}`, 'PUT', { cpfCnpj: normalizedExpectedTaxId });
    const updatedTaxId = await getAsaasCustomerTaxId(customerId);
    if (updatedTaxId !== normalizedExpectedTaxId) {
      throw new Error('Não foi possível confirmar o CPF/CNPJ atualizado no Asaas. Tente novamente em instantes.');
    }
  }
}

export async function assertAsaasCustomerTaxId(customerId: string, expectedTaxId: string) {
  const actualTaxId = await getAsaasCustomerTaxId(customerId);
  const normalizedExpectedTaxId = expectedTaxId.replace(/\D/g, '');
  if (!actualTaxId || actualTaxId !== normalizedExpectedTaxId) {
    throw new Error('O CPF/CNPJ informado não corresponde ao titular cadastrado no Asaas. Solicite a conferência antes de continuar.');
  }
}
