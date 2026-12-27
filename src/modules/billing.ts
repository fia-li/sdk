import { segment } from '../encoding.js';
import type { HttpClient } from '../http.js';
import type {
  Plan,
  SubscriptionInfo,
  PlanLimits,
  Subscription,
  ConfirmCancelSubscriptionInput,
  ListResponse,
  ServiceLimits,
  MessageResponse,
  PaymentProvidersResponse,
  CreatePaymentInput,
  CreatePaymentResult,
  CryptoView,
} from '../types/index.js';

export class BillingModule {
  constructor(private readonly http: HttpClient) {}

  async listPlans(): Promise<ListResponse<Plan>> {
    return this.http.get<ListResponse<Plan>>('/billing/plans');
  }

  async getPlan(slug: string): Promise<Plan> {
    return this.http.get<Plan>(`/billing/plans/${segment(slug)}`);
  }

  async getSubscription(): Promise<SubscriptionInfo> {
    return this.http.get<SubscriptionInfo>('/billing/subscription');
  }

  async getSubscriptionLimits(): Promise<PlanLimits> {
    return this.http.get<PlanLimits>('/billing/subscription/limits');
  }

  /** Step 1 of cancellation — backend emails a confirmation code; confirm via confirmCancelSubscription */
  async cancelSubscription(): Promise<MessageResponse> {
    return this.http.post<MessageResponse>('/billing/subscription/cancel');
  }

  async confirmCancelSubscription(input: ConfirmCancelSubscriptionInput): Promise<Subscription> {
    return this.http.post<Subscription>('/billing/subscription/cancel/confirm', input);
  }

  /** Get service-specific limits for current user (null = not available on plan) */
  async getServiceLimits(slug: string): Promise<ServiceLimits | null> {
    return this.http.get<ServiceLimits | null>(
      `/billing/subscription/services/${segment(slug)}/limits`,
    );
  }

  /* --- Payment --- */

  /** List enabled payment providers (which are active is controlled by admin config) */
  async getPaymentProviders(): Promise<PaymentProvidersResponse> {
    return this.http.get<PaymentProvidersResponse>('/billing/payment/providers');
  }

  /**
   * Create a payment for a plan. Comment-flow providers (DonatePay) return a donation
   * comment to include; redirect-flow providers (Boosty) return a URL.
   */
  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    return this.http.post<CreatePaymentResult>('/billing/payment/create', input);
  }

  /** My address, balance and what is still to pay */
  async getCrypto(): Promise<CryptoView> {
    return this.http.get<CryptoView>('/billing/crypto');
  }

  /** Choose the plan paid from the balance; null stops spending */
  async setCryptoPlan(planSlug: string | null): Promise<CryptoView> {
    return this.http.post<CryptoView>('/billing/crypto/plan', { planSlug });
  }
}
