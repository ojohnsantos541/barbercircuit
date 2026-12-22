import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

// Additive schema contract while the reviewed migration awaits approval.
export type BillingSubscription = {
  id: string; barbershop_id: string; environment: string; plan: 'monthly' | 'yearly' | null; status: string;
  trial_ends_at: string; paid_until: string | null; courtesy: boolean; courtesy_until: string | null;
  courtesy_reason: string | null; courtesy_by: string | null; asaas_customer_id: string | null;
  asaas_subscription_id: string | null; asaas_payment_link_id: string | null; creation_started_at: string | null; last_checked_at: string | null;
  created_at: string; updated_at: string;
};
export type BillingPayment = {
  id: string; subscription_id: string; asaas_payment_id: string; value_cents: number; due_date: string;
  status: string; invoice_url: string | null; coverage_until: string; created_at: string; updated_at: string;
};
type BillingPaymentLinkHistory = { asaas_payment_link_id: string; external_reference_id: string; subscription_id: string | null; environment: string; asaas_subscription_id: string | null; created_at: string };
type BillingPaymentLinkPaymentHistory = { asaas_payment_id: string; asaas_payment_link_id: string; subscription_id: string | null; environment: string; asaas_subscription_id: string; status: string; value_cents: number; due_date: string; invoice_url: string | null; last_event_id: string | null; created_at: string; updated_at: string };
type BillingWebhookInbox = { event_id: string; event_type: string; payment_id: string | null; subscription_id: string | null; status: 'pending' | 'processing' | 'processed'; attempts: number; last_error: string | null; received_at: string; processed_at: string | null; updated_at: string };
type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };
type BillingDatabase = Database & { public: {
  Tables: { billing_subscriptions: Table<BillingSubscription>; billing_payments: Table<BillingPayment>; billing_events: Table<{ event_id: string; created_at: string }>; billing_payment_link_history: Table<BillingPaymentLinkHistory>; billing_payment_link_payment_history: Table<BillingPaymentLinkPaymentHistory>; billing_webhook_inbox: Table<BillingWebhookInbox> };
  Functions: {
    get_admin_billing_metrics: { Args: { p_plan: 'monthly' | 'yearly' | null }; Returns: { active_shops: number; revenue_cents: number; overdue_subscriptions: number; expiring_soon: number }[] };
    claim_billing_creation: { Args: { p_id: string }; Returns: boolean };
    apply_billing_payment: { Args: { p_subscription_id: string; p_payment_id: string; p_status: string; p_value_cents: number; p_due_date: string; p_invoice_url: string | null; p_coverage_until: string; p_event_id?: string }; Returns: boolean };
  };
} };
export function billingDb(client: SupabaseClient<Database>) {
  return client as unknown as SupabaseClient<BillingDatabase>;
}
