/*
 * Crypto payments for the server of a shop: invoices, addresses of customers, what happened to them, and the check of a webhook.
 * The key belongs to a shop and not to a person, so it is not a mode of FiaLiClient.
 */
import { segment } from './encoding.js';
import { SdkError, SdkErrorCode } from './errors.js';
import { HttpClient } from './http.js';
import type { CreateInvoiceInput, CustomerAddress, CustomerAddressWithPayments, Invoice, PayEvent, PayPing } from './types/index.js';

/* Either way: a clock that is behind is as good as an old letter */
const WEBHOOK_SECONDS = 5 * 60;
const SIGNATURE = /^[0-9a-f]{64}$/i;

export interface PaymentsOptions {
  /** A key of the shop (`fls_...`), for your server only */
  key: string;
  /** Default: https://api.fia.li */
  baseUrl?: string;
  /** Milliseconds (default: 15000) */
  timeout?: number;
}

/** `Headers` of a request, or `req.headers` of Node */
export type WebhookHeaders = Headers | Record<string, string | string[] | undefined>;

export interface Payments {
  /**
   * Send the buyer to `url` of the invoice. The same `orderId` gives the same invoice, so after a timeout just repeat. One that has
   * run out comes back too: a new try needs a new `orderId`
   */
  createInvoice(input: CreateInvoiceInput): Promise<Invoice>;
  getInvoice(id: string): Promise<Invoice>;
  /** By your number of the order */
  findInvoice(orderId: string): Promise<Invoice | undefined>;
  /** Only an open one that nothing has come for */
  cancelInvoice(id: string): Promise<Invoice>;
  /**
   * The address of a customer for any number of payments of any sum. The same `customerId` gives the same address until the wallet of
   * the shop is changed, so ask every time and do not keep it. Take an id that never passes to somebody else, and not a login
   */
  customerAddress(customerId: string): Promise<CustomerAddress>;
  /** By the `id` of the address, with its payments */
  getAddress(id: string): Promise<CustomerAddressWithPayments>;
  /** What happened after the event `after`, in order. For webhooks that did not reach you: keep the last `seq` */
  events(after?: number, limit?: number): Promise<PayEvent[]>;
  /**
   * The event of a webhook, or undefined when it is not from Fia Li, was changed on the way or is older than 5 minutes.
   * `body` is the text as it came: a parsed and printed again one has another signature.
   */
  verifyWebhook(body: string | Uint8Array, headers: WebhookHeaders, secret: string): Promise<PayEvent | PayPing | undefined>;
}

export function createPayments(options: PaymentsOptions): Payments {
  if (!options.key) throw wrong('createPayments needs the key of a shop');
  const http = new HttpClient({
    baseUrl: options.baseUrl ?? 'https://api.fia.li',
    token: options.key,
    ...(options.timeout !== undefined && { timeout: options.timeout }),
  });
  const invoices = '/pay/v1/invoices';
  const addresses = '/pay/v1/addresses';

  return {
    createInvoice: (input) => http.post<Invoice>(invoices, input),
    getInvoice: async (id) => http.get<Invoice>(`${invoices}/${segment(id)}`),
    async findInvoice(orderId) {
      const { items } = await http.get<{ items: Invoice[] }>(invoices, { orderId });
      return items[0];
    },
    cancelInvoice: async (id) => http.post<Invoice>(`${invoices}/${segment(id)}/cancel`),
    customerAddress: (customerId) => http.post<CustomerAddress>(addresses, { customerId }),
    getAddress: async (id) => http.get<CustomerAddressWithPayments>(`${addresses}/${segment(id)}`),
    async events(after, limit) {
      const { items } = await http.get<{ items: PayEvent[] }>('/pay/v1/events', { after, limit });
      return items;
    },
    verifyWebhook,
  };
}

const wrong = (message: string) => new SdkError(SdkErrorCode.VALIDATION_ERROR, message);

async function verifyWebhook(body: string | Uint8Array, headers: WebhookHeaders, secret: string): Promise<PayEvent | PayPing | undefined> {
  /* These two are mistakes of the site itself. Answered with "not from Fia Li" they would be looked for in the wrong place */
  if (!secret) throw wrong('verifyWebhook needs the secret of the webhook');
  if (typeof body !== 'string' && !(body instanceof Uint8Array)) throw wrong('verifyWebhook needs the body as it came, before JSON.parse');

  const time = header(headers, 'x-fia-time') ?? '';
  const signature = header(headers, 'x-fia-signature') ?? '';
  if (!/^\d{1,12}$/.test(time) || !SIGNATURE.test(signature)) return undefined;
  if (Math.abs(Date.now() / 1000 - Number(time)) > WEBHOOK_SECONDS) return undefined;

  const text = new TextEncoder();
  const bytes = typeof body === 'string' ? text.encode(body) : body;
  const start = text.encode(`${time}.`);
  const signed = new Uint8Array(start.length + bytes.length);
  signed.set(start);
  signed.set(bytes, start.length);

  const key = await crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  /* verify() compares in constant time. Comparing two strings would tell a stranger how much of the signature is right */
  if (!await crypto.subtle.verify('HMAC', key, fromHex(signature), signed)) return undefined;
  return JSON.parse(new TextDecoder().decode(bytes)) as PayEvent | PayPing;
}

function header(headers: WebhookHeaders, name: string): string | undefined {
  if (headers instanceof Headers) return headers.get(name) ?? undefined;
  const value = Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
  return typeof value === 'string' ? value : undefined;
}

const fromHex = (text: string) => Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));
