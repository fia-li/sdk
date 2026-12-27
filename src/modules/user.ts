import { segment } from '../encoding.js';
import type { HttpClient } from '../http.js';
import type {
  UserProfile,
  SubscriptionInfo,
  PaymentComment,
  MessageResponse,
} from '../types/index.js';

export class UserModule {
  constructor(private readonly http: HttpClient) {}

  async getProfile(): Promise<UserProfile> {
    return this.http.get<UserProfile>('/me');
  }

  async getSubscription(): Promise<SubscriptionInfo | null> {
    return this.http.get<SubscriptionInfo | null>('/me/subscription');
  }

  /** Step 1 of deleting the account: a code goes to my email */
  async requestDeletion(): Promise<MessageResponse> {
    return this.http.post<MessageResponse>('/me/deletion');
  }

  /** Step 2: the account is erased with everything in it. This cannot be undone */
  async confirmDeletion(code: string): Promise<MessageResponse> {
    return this.http.post<MessageResponse>('/me/deletion/confirm', { code });
  }

  async getPaymentComment(planSlug?: string): Promise<PaymentComment> {
    const path = planSlug
      ? `/me/payment-comment/${segment(planSlug)}`
      : '/me/payment-comment';
    return this.http.get<PaymentComment>(path);
  }
}
