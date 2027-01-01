import type { PersonalKey } from './auth.js';

export type PayCoin = 'USDT' | 'TON';

/* --- Shops --- */

export interface Shop {
  id: string;
  name: string;
  site: string;
  /** The wallet of the owner, like `UQAb...`. Payments go straight there: Fia Li never holds them */
  wallet: string;
  webhookUrl: string | null;
  /** `off`: by the owner. `blocked`: by Fia Li. Both issue no invoices, and the open ones cannot be paid */
  status: 'active' | 'off' | 'blocked';
  createdAt: string;
}

/** `hint` is the end of the key */
export type ShopKey = PersonalKey;

export interface ShopList {
  items: Shop[];
  /** Whether you may make a shop */
  open: boolean;
}

export interface ShopDetails extends Shop {
  keys: ShopKey[];
  /** Open invoices nothing has come for that are paid to another wallet than the shop has now: they were issued before it was changed */
  openElsewhere: number;
  /** The same, but some money has come already, and it went to that wallet */
  partlyElsewhere: number;
}

export interface CreateShopInput {
  name: string;
  site: string;
  wallet: string;
  webhookUrl?: string;
}

export interface CreatedShop {
  shop: Shop;
  /** `fls_...`, shown once */
  key: string;
  /** Shown once */
  webhookSecret: string;
}

export interface UpdateShopInput {
  name?: string;
  site?: string;
  wallet?: string;
  webhookUrl?: string | null;
  status?: 'active' | 'off';
}

export interface CreatedShopKey {
  /** Shown once */
  key: string;
  item: ShopKey;
}

export interface WebhookTest {
  delivered: boolean;
  /** HTTP status of your answer */
  status: number | null;
  error: string | null;
}

/* --- Invoices --- */

/** `expired` and `cancelled` can still become `paid`: money that comes late counts */
export type InvoiceStatus = 'open' | 'paid' | 'expired' | 'cancelled';

export interface Invoice {
  id: string;
  /** Your number of the order */
  orderId: string;
  title: string;
  /** What was asked for, in cents of a dollar */
  cents: number;
  /** What has come so far, in cents of a dollar */
  received: number;
  status: InvoiceStatus;
  /** The page to send the buyer to */
  url: string;
  /** Where its money goes: the wallet the shop had when it was issued */
  wallet: string;
  returnUrl: string | null;
  expiresAt: string;
  paidAt: string | null;
  createdAt: string;
}

export interface CreateInvoiceInput {
  /** One for every invoice: the same number gives the same invoice, even one that has run out */
  orderId: string;
  /** The buyer reads it on the page */
  title: string;
  cents: number;
  /** Where the page of payment offers to go back to */
  returnUrl?: string;
  /** How long the invoice waits: 10 to 4320, 60 by default */
  minutes?: number;
}

/** By hand: an invoice without an order gets a number by itself */
export type IssueInvoiceInput = Omit<CreateInvoiceInput, 'orderId'> & { orderId?: string };

export interface ListInvoicesQuery {
  status?: InvoiceStatus;
  /** `createdAt` of the last one you have */
  before?: string;
  limit?: number;
}

export interface CancelOpenInvoicesOptions {
  /** ISO 8601. Everything issued from that time on goes too, and not only what is paid to another wallet */
  since?: string;
  /** Also those a part has come for, but only the ones paid to another wallet. A thief may keep his invoices alive with a cent */
  partly?: boolean;
}

export interface InvoicePage {
  items: Invoice[];
  /** Whether there are older ones */
  more: boolean;
}

export interface InvoicePayment {
  coin: PayCoin;
  /** In the smallest units: 1500000 is 1.5 with 6 `decimals` */
  amount: string;
  decimals: number;
  cents: number;
  txHash: string;
  sender: string | null;
  at: string;
}

export type InvoiceEventKind = 'invoice.paid' | 'invoice.partly_paid' | 'invoice.overpaid' | 'invoice.expired' | 'invoice.cancelled';

/** How a webhook went */
export interface WebhookDelivery {
  seq: number;
  kind: InvoiceEventKind;
  createdAt: string;
  attempts: number;
  deliveredAt: string | null;
  /** When it is tried again; null: never */
  nextAt: string | null;
  lastError: string | null;
}

export interface InvoiceDetails extends Invoice {
  payments: InvoicePayment[];
  events: WebhookDelivery[];
}

/* --- What the payer sees --- */

export interface Quote {
  coin: PayCoin;
  /** In the smallest units, like everything here */
  amount: string;
  decimals: number;
  /** What is still to pay */
  left: string;
  /** Dollars for one coin */
  rate: string;
  /** The price holds until then */
  until: string;
  address: string;
  /** Tells whose money it is. A transfer without it is not found */
  comment: string;
  /** `ton://transfer/...` with the address, the sum and the comment */
  link: string;
}

export interface Checkout extends Pick<Invoice, 'id' | 'title' | 'cents' | 'received' | 'status' | 'expiresAt' | 'returnUrl'> {
  shop: Pick<Shop, 'name' | 'site'>;
  /** `false`: the shop takes no payments now, and `getQuote` is refused with `PAY_SHOP_OFF` */
  accepts: boolean;
  coins: PayCoin[];
  quotes: Quote[];
}

/* --- What the server of a shop hears --- */

export interface PayEvent {
  /** Grows with every event of the shop */
  seq: number;
  kind: InvoiceEventKind;
  data: {
    invoice: Pick<Invoice, 'id' | 'orderId' | 'status' | 'cents' | 'received'>;
    /** The transfer that made it happen */
    payment?: Pick<InvoicePayment, 'coin' | 'amount' | 'decimals' | 'cents' | 'txHash'>;
  };
  createdAt: string;
}

/** Sent by the button "Test" and by `client.pay.testWebhook` */
export interface PayPing {
  seq: number;
  kind: 'ping';
  data: unknown;
  createdAt: string;
}
