import { segment } from '../encoding.js';
import type { HttpClient } from '../http.js';
import type {
  Mailbox,
  Filter,
  CreateMailboxInput,
  UpdateMailboxInput,
  ListMailboxesQuery,
  CreateFilterInput,
  UpdateFilterInput,
  DomainToggle,
  CreateDomainToggleInput,
  UpdateDomainToggleInput,
  ListDomainTogglesQuery,
  PaginatedResponse,
  ListResponse,
  MessageResponse,
  ForwardAddress,
  AddForwardAddressInput,
  ConfirmForwardAddressResult,
  MailboxStats,
  MailUsage,
} from '../types/index.js';

export class MailModule {
  constructor(private readonly http: HttpClient) {}

  /** Letters to you and answers through your masks today, beside the limits of your plan, and how many wait or were never delivered */
  async getUsage(): Promise<MailUsage> {
    return this.http.get<MailUsage>('/mail/usage');
  }

  /* --- Mailboxes --- */

  async listMailboxes(query?: ListMailboxesQuery): Promise<PaginatedResponse<Mailbox>> {
    return this.http.get<PaginatedResponse<Mailbox>>('/mail/mailboxes', query as Record<string, unknown>);
  }

  async getMailbox(id: string): Promise<Mailbox> {
    return this.http.get<Mailbox>(`/mail/mailboxes/${segment(id)}`);
  }

  /** Domains a new mask can be on, the usual one first */
  async listMaskDomains(): Promise<ListResponse<string>> {
    return this.http.get<ListResponse<string>>('/mail/domains');
  }

  async createMailbox(input: CreateMailboxInput): Promise<Mailbox> {
    return this.http.post<Mailbox>('/mail/mailboxes', input);
  }

  async updateMailbox(id: string, input: UpdateMailboxInput): Promise<Mailbox> {
    return this.http.patch<Mailbox>(`/mail/mailboxes/${segment(id)}`, input);
  }

  async deleteMailbox(id: string): Promise<MessageResponse> {
    return this.http.delete<MessageResponse>(`/mail/mailboxes/${segment(id)}`);
  }

  /** Statistics for the last `days`, 30 by default */
  async getMailboxStats(id: string, days?: number): Promise<MailboxStats> {
    return this.http.get<MailboxStats>(`/mail/mailboxes/${segment(id)}/stats`, { days });
  }

  /* --- Forwarding addresses (only verified ones can be a mask's forward target) --- */

  async listForwardAddresses(): Promise<ListResponse<ForwardAddress>> {
    return this.http.get<ListResponse<ForwardAddress>>('/mail/forward-addresses');
  }

  async addForwardAddress(input: AddForwardAddressInput): Promise<ForwardAddress> {
    return this.http.post<ForwardAddress>('/mail/forward-addresses', input);
  }

  async resendForwardAddressVerification(id: string): Promise<MessageResponse> {
    return this.http.post<MessageResponse>(`/mail/forward-addresses/${segment(id)}/resend`);
  }

  async deleteForwardAddress(id: string): Promise<MessageResponse> {
    return this.http.delete<MessageResponse>(`/mail/forward-addresses/${segment(id)}`);
  }

  async confirmForwardAddress(token: string): Promise<ConfirmForwardAddressResult> {
    return this.http.post<ConfirmForwardAddressResult>('/mail/forward-addresses/confirm', { token });
  }

  /* --- Filters --- */

  async listFilters(mailboxId: string): Promise<ListResponse<Filter>> {
    return this.http.get<ListResponse<Filter>>(`/mail/mailboxes/${segment(mailboxId)}/filters`);
  }

  async createFilter(mailboxId: string, input: CreateFilterInput): Promise<Filter> {
    return this.http.post<Filter>(`/mail/mailboxes/${segment(mailboxId)}/filters`, input);
  }

  async updateFilter(filterId: string, input: UpdateFilterInput): Promise<Filter> {
    return this.http.patch<Filter>(`/mail/filters/${segment(filterId)}`, input);
  }

  async deleteFilter(filterId: string): Promise<MessageResponse> {
    return this.http.delete<MessageResponse>(`/mail/filters/${segment(filterId)}`);
  }

  /* --- Domain Toggles --- */

  /** Sites that wrote to the mask, the latest first */
  async listDomainToggles(
    mailboxId: string,
    query?: ListDomainTogglesQuery,
  ): Promise<{ items: DomainToggle[]; total: number }> {
    return this.http.get<{ items: DomainToggle[]; total: number }>(
      `/mail/mailboxes/${segment(mailboxId)}/domains`,
      query as Record<string, unknown>,
    );
  }

  async createDomainToggle(mailboxId: string, input: CreateDomainToggleInput): Promise<DomainToggle> {
    return this.http.post<DomainToggle>(
      `/mail/mailboxes/${segment(mailboxId)}/domains`,
      input,
    );
  }

  async updateDomainToggle(mailboxId: string, toggleId: string, input: UpdateDomainToggleInput): Promise<DomainToggle> {
    return this.http.patch<DomainToggle>(
      `/mail/mailboxes/${segment(mailboxId)}/domains/${segment(toggleId)}`,
      input,
    );
  }

  async deleteDomainToggle(mailboxId: string, toggleId: string): Promise<MessageResponse> {
    return this.http.delete<MessageResponse>(
      `/mail/mailboxes/${segment(mailboxId)}/domains/${segment(toggleId)}`,
    );
  }
}
