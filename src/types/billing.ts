export interface PlanLimits {
  maxMailboxes: number;
  maxFiltersPerMailbox: number;
  maxForwardsPerDay: number;
  customDomains: boolean;
  apiAccess: boolean;
  prioritySupport: boolean;
}

export interface Plan {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  price: string;
  currency: string;
  interval: 'month' | 'year' | 'lifetime';
  limits: PlanLimits;
  services: Record<string, Record<string, number | boolean | string>>;
  features: string[];
  isActive: boolean;
  sortOrder: number;
  /** Price for USDT and Toncoin; null = not sold for them */
  priceUsd: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Subscription {
  id: string;
  userId: string;
  planId: string;
  status: 'active' | 'cancelled' | 'expired';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionInfo {
  plan: Plan;
  subscription: Subscription | null;
  isActive: boolean;
  /** Paid plans that wait frozen until the higher one ends. `billing.getSubscription()` tells about them */
  paused?: PausedPlan[];
}

export interface PausedPlan {
  id: string;
  /** Slug of the plan */
  plan: string;
  /** What is left of it once it goes on */
  secondsLeft: number;
}

/* --- Input types --- */

export interface ConfirmCancelSubscriptionInput {
  code: string;
}

/* --- Payment --- */

export interface PaymentProviderInfo {
  id: string;
  name: string;
  type: 'comment' | 'redirect';
  description: string;
}

export interface PaymentProvidersResponse {
  providers: PaymentProviderInfo[];
}

export interface CreatePaymentInput {
  planSlug: string;
  provider: 'donatepay' | 'boosty';
}

/**
 * POST /billing/payment/create result — a discriminated union:
 * comment-flow (DonatePay) carries `type: 'comment'`; redirect-flow
 * (Boosty) carries `redirectUrl` + `message`.
 */
export type CreatePaymentResult =
  | { type: 'comment'; comment: string; instructions: string; donatepayUrl: string }
  | { redirectUrl: string | null; message: string };

/** Payments in USDT and Toncoin: an address of your own and a balance the plan is paid from */
export interface CryptoAccount {
  /** TON address, takes USDT on TON and Toncoin */
  address: string;
  balanceUsd: string;
  plan: string | null;
  /** waiting_end: the chosen plan starts when the current one ends */
  state: 'off' | 'waiting_payment' | 'waiting_end' | 'active';
  until: string | null;
  /** What to send for 1, 6 and 12 periods, the balance already taken off */
  options: Array<{ periods: number; usd: string; usdt: string; ton: string | null }>;
  history: Array<{ id: number; kind: 'deposit' | 'purchase' | 'refund' | 'rounding'; usd: string; plan: string | null; note: string | null; createdAt: string }>;
}

export interface CryptoView {
  enabled: boolean;
  account: CryptoAccount | null;
}
