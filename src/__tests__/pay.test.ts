import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test';
import { createHmac } from 'node:crypto';
import { FiaLiClient } from '../client';
import { SdkError, SdkErrorCode } from '../errors';
import { createPayments } from '../payments';
import type { PayEvent } from '../types';

const originalFetch = globalThis.fetch;
interface Seen { method: string; url: string; body: unknown; auth: string | undefined }
let seen: Seen[];
let answer: (request: Seen) => Response;

beforeEach(() => {
  seen = [];
  answer = () => Response.json({ status: 1, data: {} });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const request = {
      method: init.method!, url, body: init.body ? JSON.parse(init.body as string) : undefined,
      auth: (init.headers as Record<string, string>)['Authorization'],
    };
    seen.push(request);
    return answer(request);
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = originalFetch; setSystemTime(); });

const asked = () => seen.map(({ method, url, body }) => [method, url.replace('https://api.fia.li', ''), body]);

describe('client.pay', () => {
  const fia = new FiaLiClient({ token: 'jwt' });

  it('calls the paths of the contract', async () => {
    const shop = { name: 'Beans', site: 'https://beans.example', wallet: 'UQwallet' };
    await fia.pay.listShops();
    await fia.pay.createShop(shop);
    await fia.pay.getShop('s');
    await fia.pay.updateShop('s', { webhookUrl: null, status: 'off' });
    await fia.pay.deleteShop('s');
    await fia.pay.createKey('s', 'server');
    await fia.pay.revokeKey('s', 'k');
    await fia.pay.renewWebhookSecret('s');
    await fia.pay.testWebhook('s');
    await fia.pay.listInvoices('s', { status: 'paid', before: '2027-01-01T00:00:00.000Z', limit: 50 });
    await fia.pay.createInvoice('s', { title: 'Coffee', cents: 1999 });
    await fia.pay.getInvoice('s', 'i');
    await fia.pay.cancelInvoice('s', 'i');
    await fia.pay.getCheckout('i');
    await fia.pay.getQuote('i', 'USDT');
    expect(asked()).toEqual([
      ['GET', '/pay/shops', undefined],
      ['POST', '/pay/shops', shop],
      ['GET', '/pay/shops/s', undefined],
      ['PATCH', '/pay/shops/s', { webhookUrl: null, status: 'off' }],
      ['DELETE', '/pay/shops/s', undefined],
      ['POST', '/pay/shops/s/keys', { name: 'server' }],
      ['DELETE', '/pay/shops/s/keys/k', undefined],
      ['POST', '/pay/shops/s/webhook-secret', undefined],
      ['POST', '/pay/shops/s/webhook-test', undefined],
      ['GET', '/pay/shops/s/invoices?status=paid&before=2027-01-01T00%3A00%3A00.000Z&limit=50', undefined],
      ['POST', '/pay/shops/s/invoices', { title: 'Coffee', cents: 1999 }],
      ['GET', '/pay/shops/s/invoices/i', undefined],
      ['POST', '/pay/shops/s/invoices/i/cancel', undefined],
      ['GET', '/pay/checkout/i', undefined],
      ['POST', '/pay/checkout/i/quote', { coin: 'USDT' }],
    ]);
  });

  it('cancels open invoices in pieces until there are no more, and counts them', async () => {
    const pieces = [{ cancelled: 200, more: true }, { cancelled: 200, more: true }, { cancelled: 7, more: false }];
    answer = () => Response.json({ status: 1, data: pieces.shift() });
    expect(await fia.pay.cancelOpenInvoices('s')).toBe(407);
    expect(asked()).toEqual(Array(3).fill(['POST', '/pay/shops/s/invoices/cancel-open', {}]));

    seen = [];
    pieces.push({ cancelled: 0, more: false });
    expect(await fia.pay.cancelOpenInvoices('s', { since: '2027-01-01T00:00:00.000Z' })).toBe(0);
    expect(asked()).toEqual([['POST', '/pay/shops/s/invoices/cancel-open', { since: '2027-01-01T00:00:00.000Z' }]]);

    seen = [];
    pieces.push({ cancelled: 200, more: true }, { cancelled: 1, more: false });
    expect(await fia.pay.cancelOpenInvoices('s', { partly: true })).toBe(201);
    expect(asked()).toEqual(Array(2).fill(['POST', '/pay/shops/s/invoices/cancel-open', { partly: true }]));
  });

  it('does not go round for ever when nothing can be cancelled, and a refusal in the middle is heard', async () => {
    answer = () => Response.json({ status: 1, data: { cancelled: 0, more: true } });
    expect(await fia.pay.cancelOpenInvoices('s')).toBe(0);
    expect(seen).toHaveLength(1);

    answer = () => seen.length < 3
      ? Response.json({ status: 1, data: { cancelled: 200, more: true } })
      : Response.json({ status: 0, error: { code: 1005, message: 'Slow down' } }, { status: 429 });
    await expect(fia.pay.cancelOpenInvoices('s')).rejects.toMatchObject({ code: SdkErrorCode.RATE_LIMIT });
  });

  it('an id cannot climb to another path', async () => {
    for (const bad of ['', '.', '..']) {
      await expect(fia.pay.deleteShop(bad)).rejects.toBeInstanceOf(SdkError);
      await expect(fia.pay.revokeKey('s', bad)).rejects.toBeInstanceOf(SdkError);
      await expect(fia.pay.cancelInvoice('s', bad)).rejects.toBeInstanceOf(SdkError);
      await expect(fia.pay.getQuote(bad, 'TON')).rejects.toBeInstanceOf(SdkError);
      await expect(fia.pay.cancelOpenInvoices(bad)).rejects.toBeInstanceOf(SdkError);
    }
    await fia.pay.getCheckout('a/../b');
    expect(asked()).toEqual([['GET', '/pay/checkout/a%2F..%2Fb', undefined]]);
  });

  it('a refusal comes with its own code', async () => {
    answer = () => Response.json({ status: 0, error: { code: 8004, message: 'Shops are closed' } }, { status: 403 });
    const input = { name: 'Beans', site: 'https://beans.example', wallet: 'UQwallet' };
    await expect(fia.pay.createShop(input)).rejects.toMatchObject({ code: SdkErrorCode.PAY_SHOPS_CLOSED, httpStatus: 403 });
  });
});

describe('createPayments', () => {
  const payments = createPayments({ key: 'fls_key' });

  it('calls the paths of the contract with the key of the shop', async () => {
    answer = ({ url }) => Response.json({ status: 1, data: url.includes('?') ? { items: [{ id: 'i' }] } : { id: 'i' } });
    await payments.createInvoice({ orderId: '1042', title: 'Coffee', cents: 1999, returnUrl: 'https://beans.example/1042', minutes: 30 });
    await payments.getInvoice('i');
    expect(await payments.findInvoice('10 42&x=1')).toMatchObject({ id: 'i' });
    await payments.cancelInvoice('i');
    await payments.events(41);
    await payments.events(0, 10);
    expect(asked()).toEqual([
      ['POST', '/pay/v1/invoices', { orderId: '1042', title: 'Coffee', cents: 1999, returnUrl: 'https://beans.example/1042', minutes: 30 }],
      ['GET', '/pay/v1/invoices/i', undefined],
      ['GET', '/pay/v1/invoices?orderId=10+42%26x%3D1', undefined],
      ['POST', '/pay/v1/invoices/i/cancel', undefined],
      ['GET', '/pay/v1/events?after=41', undefined],
      ['GET', '/pay/v1/events?after=0&limit=10', undefined],
    ]);
    expect(new Set(seen.map(({ auth }) => auth))).toEqual(new Set(['Bearer fls_key']));
  });

  it('events come as a list, and an unknown order as undefined', async () => {
    const event = { seq: 42, kind: 'invoice.paid', data: {}, createdAt: '2027-01-01T00:00:00.000Z' };
    answer = ({ url }) => Response.json({ status: 1, data: { items: url.includes('events') ? [event] : [] } });
    expect(await payments.events()).toEqual([event] as never);
    expect(seen[0]!.url).toBe('https://api.fia.li/pay/v1/events');
    expect(await payments.findInvoice('nobody')).toBeUndefined();
  });

  it('another sum for the same order is refused, and a wrong key is not asked about twice', async () => {
    answer = () => Response.json({ status: 0, error: { code: 8003, message: 'Taken' } }, { status: 409 });
    await expect(payments.createInvoice({ orderId: '1', title: 'x', cents: 2 })).rejects.toMatchObject({ code: SdkErrorCode.PAY_ORDER_TAKEN });
    seen = [];
    answer = () => Response.json({ status: 0, error: { code: 1001, message: 'Unauthorized' } }, { status: 401 });
    await expect(payments.getInvoice('i')).rejects.toMatchObject({ httpStatus: 401 });
    expect(seen).toHaveLength(1);
  });

  it('the key is required and is not seen in a log', async () => {
    expect(() => createPayments({ key: '' })).toThrow(SdkError);
    expect(Bun.inspect(payments, { depth: 9 })).not.toContain('fls_key');
    await createPayments({ key: 'k', baseUrl: 'https://api.test/' }).getInvoice('i');
    expect(seen.at(-1)!.url).toBe('https://api.test/pay/v1/invoices/i');
  });
});

describe('verifyWebhook', () => {
  const { verifyWebhook } = createPayments({ key: 'fls_key' });
  const SECRET = 'whs_secret';
  const NOW = 1_798_800_000;
  const event: PayEvent = {
    seq: 7, kind: 'invoice.paid', createdAt: '2027-01-01T00:00:00.000Z',
    data: {
      invoice: { id: 'i', orderId: '1042', status: 'paid', cents: 1999, received: 1999 },
      payment: { coin: 'USDT', amount: '19990000', decimals: 6, cents: 1999, txHash: 'hash' },
    },
  };
  const body = JSON.stringify({ ...event, title: 'Кофе' });
  const sign = (text: string, time: number | string = NOW, secret = SECRET) => createHmac('sha256', secret).update(`${time}.${text}`).digest('hex');
  const headers = (signature: string, time: number | string = NOW) => new Headers({ 'X-Fia-Time': String(time), 'X-Fia-Signature': signature });

  beforeEach(() => { setSystemTime(new Date(NOW * 1000)); });

  it('gives the event of a genuine one, however the server holds its body and headers', async () => {
    const signature = sign(body);
    const node = { 'x-fia-time': String(NOW), 'x-fia-signature': signature, accept: undefined, 'set-cookie': ['a', 'b'] };
    const capital = { 'X-Fia-Time': String(NOW), 'X-Fia-Signature': signature.toUpperCase() };
    for (const given of [headers(signature), node, capital]) expect(await verifyWebhook(body, given, SECRET)).toMatchObject(event);
    expect(await verifyWebhook(Buffer.from(body), node, SECRET)).toMatchObject(event);
  });

  it('refuses what was changed, signed with another secret or not signed at all', async () => {
    const good = sign(body);
    const cases: Record<string, [string, Headers]> = {
      'another sum': [body.replace('1999', '9999'), headers(good)],
      'another secret': [body, headers(sign(body, NOW, 'whs_other'))],
      'another time under the same signature': [body, headers(good, NOW - 1)],
      'the body alone is signed': [body, headers(createHmac('sha256', SECRET).update(body).digest('hex'))],
      'half of the signature': [body, headers(good.slice(0, 32))],
      'not a signature': [body, headers('z'.repeat(64))],
      'an empty signature': [body, headers('')],
      'no headers': [body, new Headers()],
      'no time': [body, new Headers({ 'X-Fia-Signature': sign(body, '') })],
      'not a time': [body, headers(sign(body, 'NaN'), 'NaN')],
    };
    for (const [name, [text, given]] of Object.entries(cases)) expect(await verifyWebhook(text, given, SECRET), name).toBeUndefined();
  });

  it('refuses a genuine one that is older than 5 minutes or comes from the future', async () => {
    for (const [shift, isGood] of [[-300, true], [-301, false], [-86_400, false], [300, true], [301, false]] as const) {
      const time = NOW + shift;
      const result = await verifyWebhook(body, headers(sign(body, time), time), SECRET);
      expect(result !== undefined, String(shift)).toBe(isGood);
    }
  });

  it('a mistake of the site itself is an error and not a refusal', async () => {
    await expect(verifyWebhook(body, headers(sign(body)), '')).rejects.toBeInstanceOf(SdkError);
    await expect(verifyWebhook(JSON.parse(body) as string, headers(sign(body)), SECRET)).rejects.toThrow('before JSON.parse');
  });
});
