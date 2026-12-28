import type { PageQuery, RenewedLimitUsage } from './common.js';

export interface Mailbox {
  id: string;
  userId: string;
  mask: string;
  forwardTo: string;
  label: string | null;
  enabled: boolean;
  domainFilterMode: 'blocklist' | 'allowlist';
  createdAt: string;
  updatedAt: string;
}

export interface Filter {
  id: string;
  mailboxId: string;
  type: 'allow' | 'block';
  pattern: string;
  isRegex: boolean;
  enabled: boolean;
  createdAt: string;
}

/* --- Input types --- */

export interface CreateMailboxInput {
  /* The part before the @ */
  mask: string;
  /* One of `listMaskDomains()`, the first of them by default */
  domain?: string;
  forwardTo: string;
  label?: string;
  enabled?: boolean;
}

export interface UpdateMailboxInput {
  forwardTo?: string;
  label?: string | null;
  enabled?: boolean;
  domainFilterMode?: 'blocklist' | 'allowlist';
}

export interface ListMailboxesQuery {
  limit?: number;
  offset?: number;
  enabled?: boolean;
}

export interface CreateFilterInput {
  type: 'allow' | 'block';
  pattern: string;
  isRegex?: boolean;
  enabled?: boolean;
}

export interface UpdateFilterInput {
  type?: 'allow' | 'block';
  pattern?: string;
  isRegex?: boolean;
  enabled?: boolean;
}

/* --- Domain Toggles --- */

export interface DomainToggle {
  id: string;
  mailboxId: string;
  domain: string;
  enabled: boolean;
  /* Letters from this site, those that were stopped too */
  hitCount: number;
  lastLetterAt: string | null;
  createdAt: string;
}

export interface CreateDomainToggleInput {
  domain: string;
  enabled?: boolean;
}

export interface UpdateDomainToggleInput {
  enabled: boolean;
}

export interface ListDomainTogglesQuery extends PageQuery {
  search?: string;
}

export interface ForwardAddress {
  id: string;
  email: string;
  verified: boolean;
  isAccountEmail: boolean;
  /* Masks that forward to this address */
  maskCount: number;
  /* The letter with the link has not left us yet and will go by itself */
  letterWaiting: boolean;
  /* Unconfirmed: masks stay paused until this moment, then they are switched off */
  pausedUntil: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface AddForwardAddressInput {
  email: string;
}

export interface ConfirmForwardAddressResult {
  email: string;
}

export interface MailStatusCounts {
  forwarded: number;
  blocked: number;
  deferred: number;
  rejected: number;
  error: number;
}

export interface MailboxStats {
  days: number;
  totals: MailStatusCounts;
  daily: Array<{ date: string } & MailStatusCounts>;
  topDomains: Array<{ domain: string; hits: number; blocked: boolean }>;
  distinctDomains: number;
  leak: { suspected: boolean; newDomains: Array<{ domain: string; firstSeen: string }> };
}

export interface MailUsage {
  /** Letters to you today. Your answers have the same limit and are counted apart */
  forwards: RenewedLimitUsage;
  replies: RenewedLimitUsage;
  /** Letters and answers that wait to be sent right now */
  waiting: number;
  /** Letters and answers of the last 30 days that never reached the receiver */
  undelivered: number;
}
