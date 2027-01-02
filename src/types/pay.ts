import type { PersonalKey } from './auth.js';

export type PayCoin = 'USDT' | 'TON';

/* --- Shops --- */

export interface Shop {
  id: string;
  name: string;
  site: string;
  /**
   * The wallet of the owner, like `UQAb...`. What comes to the addresses of invoices and customers is passed on here. Nobody pays to
   * it directly: such a transfer belongs to no invoice and is not seen
   */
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

/** `expired` and `cancelled` can still become `paid`: late money counts, unless the invoice leads to a wallet the shop has no more */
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

/** To the address of an invoice or of a customer */
export interface InvoicePayment {
  coin: PayCoin;
  /** In the smallest units: 1500000 is 1.5 with 6 `decimals` */
  amount: string;
  decimals: number;
  cents: number;
  txHash: string;
  sender: string | null;
  at: string;
  /** Whether it was seen leaving for the wallet of the shop */
  passedOn: boolean;
}

/** Money that went from an address to the wallet it leads to */
export interface MoneyPass {
  coin: PayCoin;
  /** In the smallest units. Less than zero: the wallet did not accept the USDT and they came back */
  amount: string;
  decimals: number;
  txHash: string;
  at: string;
}

/** Money that has waited on an address for more than 30 minutes */
export interface StuckMoney {
  coin: PayCoin;
  /** In the smallest units */
  amount: string;
  decimals: number;
  since: string;
  /** `ton://transfer/...` for a wallet of the owner: asks the address to pass the money on. Not a link to pay by */
  link: string;
}

/** A token that is neither USDT nor Toncoin, sent to an address by mistake */
export interface OtherToken {
  /** In the smallest units of that token */
  amount: string;
  /** As in `StuckMoney` */
  link: string;
}

export type InvoiceEventKind =
  | 'invoice.paid' | 'invoice.partly_paid' | 'invoice.overpaid' | 'invoice.expired' | 'invoice.cancelled' | 'invoice.paid_elsewhere';

export type AddressEventKind = 'address.paid' | 'address.paid_elsewhere';

/** How a webhook went */
export interface WebhookDelivery {
  seq: number;
  kind: InvoiceEventKind | AddressEventKind;
  createdAt: string;
  attempts: number;
  deliveredAt: string | null;
  /** When it is tried again; null: never */
  nextAt: string | null;
  lastError: string | null;
}

/** For the owner. The key of a shop does not show `wallet` */
export interface InvoiceDetails extends Invoice {
  /** Where the money is passed on to: the wallet the shop had when the invoice was issued. The buyer pays to `address` */
  wallet: string;
  /** Of this invoice alone. `null` until somebody has asked for its price */
  address: string | null;
  payments: InvoicePayment[];
  passes: MoneyPass[];
  stuck: StuckMoney[];
  events: WebhookDelivery[];
}

/* --- Addresses of customers --- */

/** One customer, one address, any sum and any number of payments: for topping up a balance */
export interface CustomerAddress {
  id: string;
  /** How you call the customer */
  customerId: string;
  /** `UQ...`, the place to pay to. It leads for good to the wallet the shop had on the day it was made */
  address: string;
  /** `false`: the shop has another wallet now. Do not show it any more, `customerAddress` of `createPayments` gives a new one */
  current: boolean;
  /** All that has ever come, in cents of a dollar. To credit a balance take `payment.cents` of each event instead */
  received: number;
  /** The page to send the customer to */
  url: string;
  createdAt: string;
}

export interface CustomerAddressWithPayments extends CustomerAddress {
  /** The last 100, newest first */
  payments: InvoicePayment[];
}

/** For the owner. The key of a shop does not show `wallet` */
export interface CustomerAddressDetails extends CustomerAddressWithPayments {
  /** Where the money is passed on to. The customer pays to `address` */
  wallet: string;
  passes: MoneyPass[];
  stuck: StuckMoney[];
  events: WebhookDelivery[];
}

export interface ListAddressesQuery {
  /** A part of `customerId`, or a whole address */
  search?: string;
  /** `createdAt` of the last one you have */
  before?: string;
  limit?: number;
}

export interface CustomerAddressPage {
  items: CustomerAddress[];
  /** Whether there are older ones */
  more: boolean;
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
  /** `UQ...`, of this invoice alone and the only place to pay to. Money for another invoice sent here counts for this one */
  address: string;
  /** `ton://transfer/...` with the address and what is still to pay */
  link: string;
}

export interface InvoiceCheckout extends Pick<Invoice, 'id' | 'title' | 'cents' | 'received' | 'status' | 'expiresAt' | 'returnUrl'> {
  kind: 'invoice';
  shop: Pick<Shop, 'name' | 'site'>;
  /** `false`: the shop takes no payments now, and `getQuote` is refused with `PAY_SHOP_OFF` */
  accepts: boolean;
  coins: PayCoin[];
  quotes: Quote[];
}

/** A coin that can be sent to the address of a customer */
export interface PayWay {
  coin: PayCoin;
  /** Dollars for one coin now. A payment is counted by the rate of the moment it comes */
  rate: string;
  /** `ton://transfer/...` with the address. The payer enters the sum */
  link: string;
}

export interface AddressCheckout {
  kind: 'address';
  id: string;
  shop: Pick<Shop, 'name' | 'site'>;
  /** `false`: the shop takes no payments now, or has another wallet than this address leads to */
  accepts: boolean;
  /** `null` when `accepts` is `false`. Do not show one you have kept: it may lead to a lost wallet */
  address: string | null;
  /** A coin without a price at the moment is not here, so it can be empty */
  ways: PayWay[];
  /** Of the last day, newest first */
  payments: Pick<InvoicePayment, 'coin' | 'amount' | 'decimals' | 'cents' | 'at'>[];
}

/** The page of an invoice or of a customer's address, told apart by `kind` */
export type Checkout = InvoiceCheckout | AddressCheckout;

/* --- What the server of a shop hears --- */

/** The transfer that made an event happen */
export type EventPayment = Pick<InvoicePayment, 'coin' | 'amount' | 'decimals' | 'cents' | 'txHash'>;

/** `wallet` is where the money went, and the shop has another one now */
export type ElsewherePayment = EventPayment & { wallet: string };

interface EventOf<Kind extends string, Data> {
  /** Grows with every event of the shop. The same event may come twice, with the same number */
  seq: number;
  kind: Kind;
  data: Data;
  createdAt: string;
}

type EventInvoice = Pick<Invoice, 'id' | 'orderId' | 'status' | 'cents' | 'received'>;
type EventAddress = Pick<CustomerAddress, 'id' | 'customerId' | 'received'>;

/**
 * Before you hand over the goods for `invoice.paid`, compare `invoice.cents` with the price of the order: with a stolen key an invoice
 * for one cent can be issued under its number.
 *
 * `invoice.paid_elsewhere`: money came for a cancelled or expired invoice that leads to a wallet the shop has no more. The invoice does
 * not become paid. That wallet may be lost or belong to a thief, so hand over nothing unless `payment.wallet` is yours
 */
export type InvoiceEvent =
  | EventOf<Exclude<InvoiceEventKind, 'invoice.paid_elsewhere'>, { invoice: EventInvoice; payment?: EventPayment }>
  | EventOf<'invoice.paid_elsewhere', { invoice: EventInvoice; payment: ElsewherePayment }>;

/**
 * For `address.paid` add `payment.cents` to the balance, once for every `seq`. Not `address.received`: that is the sum of all payments.
 *
 * `address.paid_elsewhere`: the money went to a wallet the shop has no more. It may be lost or belong to a thief who pays himself, so
 * credit nothing unless `payment.wallet` is yours
 */
export type AddressEvent =
  | EventOf<'address.paid', { address: EventAddress; payment: EventPayment }>
  | EventOf<'address.paid_elsewhere', { address: EventAddress; payment: ElsewherePayment }>;

/** Told apart by `kind` */
export type PayEvent = InvoiceEvent | AddressEvent;

/** Sent by the button "Test" and by `client.pay.testWebhook` */
export interface PayPing {
  seq: number;
  kind: 'ping';
  data: unknown;
  createdAt: string;
}
