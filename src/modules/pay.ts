import { segment } from '../encoding.js';
import type { HttpClient } from '../http.js';
import type {
  CancelOpenInvoicesOptions,
  Checkout,
  CreatedShop,
  CreatedShopKey,
  CreateShopInput,
  CustomerAddressDetails,
  CustomerAddressPage,
  Invoice,
  InvoiceDetails,
  InvoicePage,
  IssueInvoiceInput,
  ListAddressesQuery,
  ListInvoicesQuery,
  OtherToken,
  PayCoin,
  Quote,
  Shop,
  ShopDetails,
  ShopList,
  UpdateShopInput,
  WebhookTest,
} from '../types/index.js';

/** Shops that take crypto, for their owner and for the one who pays. The server of a shop uses `createPayments` */
export class PayModule {
  constructor(private readonly http: HttpClient) {}

  /** My shops, and whether I may make one */
  async listShops(): Promise<ShopList> {
    return this.http.get<ShopList>('/pay/shops');
  }

  /** The key and the secret are shown once */
  async createShop(input: CreateShopInput): Promise<CreatedShop> {
    return this.http.post<CreatedShop>('/pay/shops', input);
  }

  async getShop(id: string): Promise<ShopDetails> {
    return this.http.get<ShopDetails>(this.shop(id));
  }

  /** Another wallet is for new invoices and new addresses of customers: those there are already go on leading to the old one */
  async updateShop(id: string, input: UpdateShopInput): Promise<Shop> {
    return this.http.patch<Shop>(this.shop(id), input);
  }

  /** Together with its invoices. Refused while some of them are open */
  async deleteShop(id: string): Promise<void> {
    await this.http.delete<void>(this.shop(id));
  }

  /** One more key (up to 5), shown once */
  async createKey(shopId: string, name: string): Promise<CreatedShopKey> {
    return this.http.post<CreatedShopKey>(`${this.shop(shopId)}/keys`, { name });
  }

  async revokeKey(shopId: string, keyId: string): Promise<void> {
    await this.http.delete<void>(`${this.shop(shopId)}/keys/${segment(keyId)}`);
  }

  /** A new secret of the webhook, shown once. The old one stops at once */
  async renewWebhookSecret(shopId: string): Promise<{ webhookSecret: string }> {
    return this.http.post<{ webhookSecret: string }>(`${this.shop(shopId)}/webhook-secret`);
  }

  /** Sends a `ping` to the address of the webhook and tells what came back */
  async testWebhook(shopId: string): Promise<WebhookTest> {
    return this.http.post<WebhookTest>(`${this.shop(shopId)}/webhook-test`);
  }

  /** Newest first */
  async listInvoices(shopId: string, query?: ListInvoicesQuery): Promise<InvoicePage> {
    return this.http.get<InvoicePage>(`${this.shop(shopId)}/invoices`, { ...query });
  }

  async createInvoice(shopId: string, input: IssueInvoiceInput): Promise<Invoice> {
    return this.http.post<Invoice>(`${this.shop(shopId)}/invoices`, input);
  }

  /** With its payments, where they have gone, and what your server was told about it */
  async getInvoice(shopId: string, invoiceId: string): Promise<InvoiceDetails> {
    return this.http.get<InvoiceDetails>(this.invoice(shopId, invoiceId));
  }

  /** Only an open one that nothing has come for */
  async cancelInvoice(shopId: string, invoiceId: string): Promise<Invoice> {
    return this.http.post<Invoice>(`${this.invoice(shopId, invoiceId)}/cancel`);
  }

  /**
   * Cancels many at once and returns how many: open invoices nothing has come for that are paid to another wallet than the shop has
   * now. `since` and `partly` take more of them. For a stolen sign-in or key. Safe to repeat
   */
  async cancelOpenInvoices(shopId: string, options: CancelOpenInvoicesOptions = {}): Promise<number> {
    const path = `${this.shop(shopId)}/invoices/cancel-open`;
    let total = 0;
    for (;;) {
      const { cancelled, more } = await this.http.post<{ cancelled: number; more: boolean }>(path, options);
      total += cancelled;
      /* A piece in which nothing could be cancelled would come again and again */
      if (!more || cancelled === 0) return total;
    }
  }

  /** Addresses of customers, newest first */
  async listAddresses(shopId: string, query?: ListAddressesQuery): Promise<CustomerAddressPage> {
    return this.http.get<CustomerAddressPage>(`${this.shop(shopId)}/addresses`, { ...query });
  }

  /** With its payments, where they have gone, and what your server was told about it */
  async getAddress(shopId: string, addressId: string): Promise<CustomerAddressDetails> {
    return this.http.get<CustomerAddressDetails>(this.address(shopId, addressId));
  }

  /**
   * A token sent by mistake that is neither USDT nor Toncoin, and a link to take it out. `token` is the address of its contract,
   * `addressId` is the id of an address or of an invoice. `null`: there is none of it
   */
  async findOtherToken(shopId: string, addressId: string, token: string): Promise<OtherToken | null> {
    const { found } = await this.http.post<{ found: OtherToken | null }>(`${this.address(shopId, addressId)}/other-token`, { token });
    return found;
  }

  /** What the page of payment shows, by the id of an invoice or of a customer's address (no auth required) */
  async getCheckout(id: string): Promise<Checkout> {
    return this.http.get<Checkout>(`/pay/checkout/${segment(id)}`);
  }

  /** The sum in a coin and the address to pay to (no auth required). While the last price holds, it comes back */
  async getQuote(invoiceId: string, coin: PayCoin): Promise<Quote> {
    return this.http.post<Quote>(`/pay/checkout/${segment(invoiceId)}/quote`, { coin });
  }

  private shop(id: string): string {
    return `/pay/shops/${segment(id)}`;
  }

  private invoice(shopId: string, id: string): string {
    return `${this.shop(shopId)}/invoices/${segment(id)}`;
  }

  private address(shopId: string, id: string): string {
    return `${this.shop(shopId)}/addresses/${segment(id)}`;
  }
}
