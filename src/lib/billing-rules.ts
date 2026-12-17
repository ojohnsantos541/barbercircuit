import { z } from 'zod';

export const billingPlans = {
  monthly: { label: 'Mensal', cents: 5990, cycle: 'MONTHLY', months: 1 },
  yearly: { label: 'Anual', cents: 59900, cycle: 'YEARLY', months: 12 },
} as const;
export type BillingPlan = keyof typeof billingPlans;
export const TRIAL_DAYS = 14;
export const planSchema = z.enum(['monthly', 'yearly']);
export const paidStatuses = new Set(['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'AWAITING_CHARGEBACK_REVERSAL']);
export const billingStatusLabels: Record<string, string> = {
  trial: 'Período de teste', pending: 'Aguardando pagamento', active: 'Assinatura ativa', cancelled: 'Renovação cancelada', disputed: 'Pagamento em disputa',
  PENDING: 'Pendente', OVERDUE: 'Vencido', RECEIVED: 'Pago', CONFIRMED: 'Confirmado', RECEIVED_IN_CASH: 'Pago', REFUNDED: 'Estornado', DELETED: 'Cancelado', CHARGEBACK_REQUESTED: 'Em disputa', CHARGEBACK_DISPUTE: 'Em disputa', AWAITING_CHARGEBACK_REVERSAL: 'Confirmado',
};

// Calendar cycles, including the last valid day of February, not a fixed 30-day approximation.
export function coverageUntil(dueDate: string, plan: BillingPlan): string {
  const due = new Date(`${dueDate}T03:00:00.000Z`);
  if (Number.isNaN(due.getTime())) throw new Error('Data de vencimento inválida.');
  const target = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + billingPlans[plan].months, 1, 3));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(due.getUTCDate(), lastDay));
  return target.toISOString();
}

export function billingAccess(row: { courtesy: boolean; courtesy_until: string | null; paid_until: string | null; trial_ends_at: string; status: string }, now = Date.now()) {
  if (row.courtesy && (!row.courtesy_until || Date.parse(row.courtesy_until) > now)) return 'courtesy';
  if (row.status === 'disputed') return 'expired';
  if (row.paid_until && Date.parse(row.paid_until) > now) return 'paid';
  if (Date.parse(row.trial_ends_at) > now) return 'trial';
  return 'expired';
}

// When the provider is disabled, only local courtesy changes with no remote billing state are safe.
export function assertCourtesyCanChangeWithoutAsaas(row: { asaas_subscription_id: string | null; creation_started_at: string | null }) {
  if (row.asaas_subscription_id || row.creation_started_at) {
    throw new Error('Não é possível alterar a cortesia enquanto existe uma assinatura ou criação pendente no Asaas. Reative a integração somente após conferir essa situação.');
  }
}

// Reserve time for an in-flight Asaas request and final persistence before the workflow timeout.
export function assertReconciliationTimeRemaining(deadlineAt: number, now = Date.now(), reserveMs = 25_000) {
  if (now + reserveMs >= deadlineAt) throw new Error('Reconciliation time budget exceeded');
}

export function validTaxId(input: string): boolean {
  const digits = input.replace(/\D/g, '');
  if (/^(\d)\1+$/.test(digits)) return false;
  const numbers = Array.from(digits, Number);
  if (digits.length === 11) {
    for (const length of [9, 10]) {
      const sum = numbers.slice(0, length).reduce((total, digit, i) => total + digit * (length + 1 - i), 0);
      const check = (sum * 10) % 11;
      if (numbers[length] !== (check === 10 ? 0 : check)) return false;
    }
    return true;
  }
  if (digits.length === 14) {
    for (const length of [12, 13]) {
      const sum = numbers.slice(0, length).reduce((total, digit, i) => total + digit * ((length - 1 - i) % 8 + 2), 0);
      const remainder = sum % 11;
      if (numbers[length] !== (remainder < 2 ? 0 : 11 - remainder)) return false;
    }
    return true;
  }
  return false;
}

export function safeAsaasUrl(url: string | null | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && (parsed.hostname === 'asaas.com' || parsed.hostname.endsWith('.asaas.com')) ? url : null;
  } catch { return null; }
}
