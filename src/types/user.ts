import type { SubscriptionInfo } from './billing.js';

export interface UserProfile {
  id: string;
  email: string;
  role: 'admin' | 'user';
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  subscription: SubscriptionInfo | null;
  stats: {
    mailboxes: number;
    mailboxLimit: number;
  };
  twoFactorRequired?: boolean;
  maintenance?: boolean;
}

export interface PaymentComment {
  comment: string;
  instructions: string;
}
