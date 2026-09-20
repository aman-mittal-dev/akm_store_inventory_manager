import { ApiUser } from "./authService";
import { apiFetch } from "../lib/api";

export interface BillingSubscriptionHistoryItem {
  id: string;
  status: string;
  stripe_status: string;
  plan: string;
  plan_label: string;
  custom_months: number | null;
  amount_inr: number;
  start_at: string | null;
  current_period_end: string | null;
  ended_at: string | null;
  cancel_at_period_end: boolean;
}

export interface BillingInvoiceHistoryItem {
  id: string;
  number: string | null;
  status: string;
  description: string;
  amount_inr: number;
  currency: string;
  created_at: string | null;
  period_start: string | null;
  period_end: string | null;
  hosted_invoice_url: string | null;
  invoice_pdf: string | null;
  subscription_id: string | null;
}

export interface BillingHistory {
  subscriptions: BillingSubscriptionHistoryItem[];
  invoices: BillingInvoiceHistoryItem[];
}

export async function createStripeCheckoutSession(body: {
  plan: string;
  custom_months?: number;
}) {
  return apiFetch<{ checkout_url: string }>("/payments/stripe/create-checkout-session", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function createStripeBillingPortalSession() {
  return apiFetch<{ portal_url: string }>("/payments/stripe/billing-portal", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function verifyStripeCheckoutSession(session_id: string) {
  return apiFetch<{ ok: boolean; user: ApiUser }>("/payments/stripe/verify-checkout-session", {
    method: "POST",
    body: JSON.stringify({ session_id }),
  });
}

export async function fetchStripeBillingHistory() {
  return apiFetch<BillingHistory>("/payments/stripe/billing-history", {
    method: "GET",
  });
}
