# @fia-li/sdk

[![CI](https://github.com/fia-li/sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/fia-li/sdk/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@fia-li/sdk?color=ff5b93)](https://www.npmjs.com/package/@fia-li/sdk)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Dependencies](https://img.shields.io/badge/dependencies-0-3da639)
[![License: MIT](https://img.shields.io/badge/license-MIT-3da639)](LICENSE)

[English](#english) | [Русский](#русский)

---

## English

TypeScript client for [Fia Li](https://fia.li): sign people in with their Fia Li account, verify their tokens on your server and call the API. The site fia.li runs on this same package.

```bash
npm install @fia-li/sdk
# or
bun add @fia-li/sdk
```

Works in Node 20+, Bun and Cloudflare Workers, without dependencies. The code runs in browsers too, but the API answers only pages of fia.li and services in its row, so call it from your server. The package is an ES module; `require('@fia-li/sdk')` works from Node 22.12.

The guide is on [fia.li/docs](https://fia.li/docs). This repository is a mirror of the package folder in our main repository: issues and pull requests are welcome here, and we carry them over.

## Sign in with Fia Li

This is the OAuth 2.0 authorization code flow with PKCE, run from your app's server. You need a client id, a client secret and a registered redirect URI. The secret is required even with PKCE, so the code exchange cannot run in a browser.

A signed-in Fia Li user can create an app with `client.oauth.createUserApp({ name, redirectUris })`. The secret is returned once.

Your app receives a user id that is different in every app, so two apps cannot match their users. It does not receive the user's email: the `email` scope is only available to apps approved by an administrator.

```typescript
import { createLogin } from '@fia-li/sdk';

const login = createLogin({
  clientId: process.env.FIALI_CLIENT_ID!,
  clientSecret: process.env.FIALI_CLIENT_SECRET!,
  redirectUri: 'https://app.example.com/callback',
});

/* Works wherever there are Request and Response: Bun, Deno, Workers, most frameworks */
export async function handle(request: Request): Promise<Response | undefined> {
  const { pathname } = new URL(request.url);
  if (pathname === '/login') return login.start('/welcome');
  /* From a form: a link could be opened by any picture on your pages */
  if (pathname === '/logout' && request.method === 'POST') return login.end(request);
  if (pathname === '/callback') {
    const result = await login.finish(request);
    /* The response starts the session and leads to /welcome. result.user.id is the person */
    return result.ok ? result.response : new Response(`Not signed in: ${result.reason}`, { status: 400 });
  }
  const user = await login.user(request);
  if (!user) return new Response('<a href="/login">Sign in with Fia Li</a>', { headers: { 'content-type': 'text/html' } });
}
```

`createLogin` checks that the person comes back in the same browser, exchanges the code and keeps the session in an encrypted cookie for 7 days, so there is nothing to store. There is no list of sessions either: if you must be able to end one from afar, keep your own and take only `user` from `finish`. The client secret encrypts the cookies unless you pass a `secret` of 32 random characters or more: replace a leaked key on your server at once.

### The button

```html
<link rel="stylesheet" href="https://fia.li/widget/button.css">

<a class="fiali-button" data-theme="light" href="/login">Sign in with Fia Li</a>
```

One class on an ordinary link, no scripts. The same file is in the package: `import '@fia-li/sdk/button.css'`. Pick a look and fit it to your site [in the docs](https://fia.li/docs/sign-in-button).

### By hand

`createSignIn({ clientId, redirectUri })` returns `url`, `state` and `codeVerifier`. Keep the last two tied to this browser, send the person to `url`, and when they come back compare `state`, exchange the `code` with `client.oauth.token` and check the token with `verifyToken`.

The code can be used once and expires after 10 minutes. To get a new access token, call `client.oauth.token` with `grant_type: 'refresh_token'`, `refresh_token`, `client_id` and `client_secret`. Each refresh returns a new refresh token; store it in place of the old one. To sign the person out of your app, call `client.oauth.revoke` with the refresh token as `token`.

## Build a service

A service is an app that Fia Li plans can set limits for. You describe those limits in a manifest and serve it as JSON over https:

```typescript
import type { ServiceManifest } from '@fia-li/sdk';

export const manifest: ServiceManifest = {
  slug: 'short-links',
  name: 'Short Links',
  version: '1.0.0',
  capabilities: [
    { key: 'maxLinks', type: 'number', label: 'Links per account', ru: { label: 'Ссылок на человека' }, defaultValue: 10 },
    { key: 'customAlias', type: 'boolean', label: 'Custom aliases', ru: { label: 'Свои адреса' }, defaultValue: false },
  ],
};
```

Requirements for the manifest:

- The URL is `https` on a domain name and the default port, answers with status 200 without redirects, within 10 seconds, with at most 64 KB.
- `slug` equals the slug the service is registered under: 2-50 lowercase letters, digits and hyphens, not starting or ending with a hyphen.
- fia.li is in English and Russian, so every limit is named in both: `label` and the optional `description` are in English, `ru` holds the same in Russian. A limit in one language is not accepted.
- At most 50 capabilities. Each `key` is unique, starts with a letter and contains letters, digits and underscores (up to 64 characters).

New services are reviewed before they go live. Send yours with your own Fia Li session:

1. Get your code with `client.services.ownerCode(slug)` and put it into the manifest as `owner`.
2. Serve the manifest at `/.well-known/fia-li.json` on your site. It is read from nowhere else: on shared hosting other people can upload files, but not there.
3. Run `client.services.check(input)`, then `client.services.submit(input)`. Redirect URIs must be on the site's host or its subdomain.

```typescript
import { FiaLiClient, type SubmissionInput } from '@fia-li/sdk';

export async function send(accessToken: string) {
  const client = new FiaLiClient({ token: accessToken });
  const input: SubmissionInput = {
    slug: 'short-links',
    name: 'Short Links',
    description: 'Shortens long links',
    descriptionRu: 'Делает длинные ссылки короткими',
    url: 'https://links.example.com',
    authorName: 'Ann',
    redirectUris: ['https://links.example.com/callback'],
    testNotes: 'Sign in and create a link',
  };
  const { checks } = await client.services.check(input);
  if (checks.some((check) => !check.ok)) return checks;
  return client.services.submit(input);
}
```

After approval the client id is the slug and the application is yours: issue its key with `client.oauth.createAppKey(slug, 'production')`. To change its rights or addresses, send a new submission.

Sign users in as above, with `scope: 'profile service:short-links'`. Then read the user's limits with their access token:

```typescript
import { FiaLiClient } from '@fia-li/sdk';

export async function linkLimit(accessToken: string): Promise<number> {
  const client = new FiaLiClient({ token: accessToken });
  const info = await client.oauth.getUserInfo();
  const limits = info.services?.['short-links'];

  /* null: the user's plan does not include the service, or the limits could not be loaded */
  if (!limits) return 0;
  return Number(limits.maxLinks ?? 0);
}
```

## Verify a token on your server

`verifyToken` checks an access token issued to an app or to an embedded service tab. It needs no secret: it downloads Fia Li's public keys and caches them.

```typescript
import { verifyToken, SdkError, SdkErrorCode } from '@fia-li/sdk';

export async function authenticate(accessToken: string) {
  try {
    return await verifyToken(accessToken, { audience: process.env.FIALI_CLIENT_ID! });
  } catch (error) {
    if (error instanceof SdkError && error.code === SdkErrorCode.INVALID_TOKEN) return null;
    throw error;
  }
}
```

| Option | Meaning |
|---|---|
| `audience` | Required. Your client id, or `service:<slug>` for an embedded tab |
| `issuer` | Default `https://api.fia.li/auth` |
| `clockTolerance` | Allowed clock difference in seconds, default 30 |

| Result | Meaning |
|---|---|
| `sub` | User id, stable for your app |
| `scopes` | Granted scopes |
| `clientId` | OAuth client the token was issued to; absent for embedded tabs |
| `expiresAt` | Unix time in seconds |

| Error code | When |
|---|---|
| `INVALID_TOKEN` | The token is malformed, forged, expired or issued to somebody else |
| `SERVICE_UNAVAILABLE` | The public keys could not be loaded and no cached key fits |

The check is local, so a token the user has revoked stays valid here until it expires, up to 15 minutes. When you need the current state, call `getUserInfo()` with that token; it fails for a revoked one.

## Take payments in USDT and Toncoin

For a shop made in the account on fia.li, under "Payments". Every invoice has an address of its own: a small contract that can only pass the money on to the wallet of the shop. Fia Li sees the payment and tells your server.

```typescript
import { createPayments, type Invoice, type InvoiceEvent } from '@fia-li/sdk';

const payments = createPayments({ key: process.env.FIALI_PAY_KEY! });

/** In your database. `tries` is how many invoices it has had */
interface Order {
  id: string;
  title: string;
  cents: number;
  tries: number;
}

/** The invoice to send the buyer to: its `url` is the page of payment */
export async function invoiceFor(order: Order, save: (order: Order) => Promise<void>) {
  /* One that has run out stays so for ever, so every try has its own number: `1042-1`, `1042-2` */
  /* Up to the first free number: with a stolen key some may have been taken ahead */
  const all: (Invoice | undefined)[] = [];
  do {
    all.push(await payments.findInvoice(`${order.id}-${all.length + 1}`));
  } while (all.length < order.tries || all.at(-1));
  /* One for another sum is not about this order: its price has changed, or somebody else has issued it */
  const ours = all.filter((one) => one?.cents === order.cents);
  /* Late money may have come for an old one, and a new one for the whole sum would take too much. On the page of a
     cancelled one nobody can pay */
  const known =
    ours.find((one) => one?.status === 'paid') ??
    ours.find((one) => one?.received && one.status !== 'cancelled') ??
    ours.find((one) => one?.status === 'open' && Date.parse(one.expiresAt) > Date.now());
  if (known) return known;

  /* Saved before the request, because its answer may be lost. A number that made no invoice is taken again */
  const tries = all.length;
  await save({ ...order, tries });
  return payments.createInvoice({ orderId: `${order.id}-${tries}`, title: order.title, cents: order.cents });
}

type PaidInvoice = InvoiceEvent['data']['invoice'];

/** `markPaid` may be called twice for one invoice, and for an old one after a new one was issued */
export async function webhook(
  request: Request,
  find: (orderId: string) => Promise<Order | undefined>,
  markPaid: (order: Order, invoice: PaidInvoice) => Promise<void>,
) {
  const event = await payments.verifyWebhook(await request.text(), request.headers, process.env.FIALI_PAY_SECRET!);
  if (!event) return new Response(null, { status: 401 });
  /* A cancelled or expired invoice that leads to a wallet the shop has no more: lost, or a thief's. Nothing is handed over by itself */
  if (event.kind === 'invoice.paid_elsewhere') console.error(`Look into ${event.data.invoice.orderId}: the money went to ${event.data.payment.wallet}`);
  if (event.kind !== 'invoice.paid') return new Response();

  const { invoice } = event.data;
  const order = await find(invoice.orderId.replace(/-\d+$/, ''));
  /* With a stolen key an invoice for ten cents can be issued under the number of a dear order */
  if (order && invoice.cents !== order.cents) console.error(`Look into ${invoice.orderId}: paid ${invoice.cents} cents, the price is ${order.cents}`);
  else if (order) await markPaid(order, invoice);
  return new Response();
}
```

To top up a balance, give every customer a permanent address. Any sum may come to it, any number of times:

```typescript
import { createPayments, type PayEvent, type PayPing } from '@fia-li/sdk';

const payments = createPayments({ key: process.env.FIALI_PAY_KEY! });

/** The page to send the customer to. Ask every time: after a change of the wallet there is a new address */
export async function topUpPage(customerId: string) {
  const { url } = await payments.customerAddress(customerId);
  return url;
}

/** For the event from `verifyWebhook`. `credit` adds the cents and saves `seq` in one transaction, and does nothing for a `seq` it has */
export async function topUp(event: PayEvent | PayPing, credit: (customerId: string, cents: number, seq: number) => Promise<void>) {
  if (event.kind === 'address.paid') {
    const { address, payment } = event.data;
    await credit(address.customerId, payment.cents, event.seq);
  }
  /* The address leads to a wallet the shop has no more. A thief could pay himself there and get a balance for it */
  if (event.kind === 'address.paid_elsewhere') {
    const { address, payment } = event.data;
    console.error(`Look into ${address.customerId}: ${payment.cents} cents went to ${payment.wallet}`);
  }
}
```

| Method | Purpose |
|---|---|
| `createInvoice({ orderId, title, cents, returnUrl?, minutes? })` | An invoice in cents of a dollar; send the buyer to its `url`. The same `orderId` gives the same invoice, even one that has run out; another sum for it is refused with `PAY_ORDER_TAKEN` |
| `getInvoice(id)`, `findInvoice(orderId)` | One invoice; `findInvoice` gives `undefined` for an unknown order |
| `cancelInvoice(id)` | Cancel an open invoice nothing has come for |
| `customerAddress(customerId)` | The address of a customer, the same until the wallet of the shop is changed. Take an id that never passes to somebody else |
| `getAddress(id)` | That address with its last 100 payments; `current: false` when it leads to a wallet the shop had before |
| `events(after?, limit?)` | What happened after the event with this `seq`, for webhooks that did not reach you |
| `verifyWebhook(body, headers, secret)` | The event, or `undefined` when the signature is wrong or the time is more than 5 minutes off. `body` is the text or the bytes as they came, before `JSON.parse` |

An invoice that has run out can still become paid, and if a newer one is paid too, the order is paid twice. A whole server, states, partial payments and limits are [in the docs](https://fia.li/docs/payments).

## Use the API

These modes are for calls made with a user's own Fia Li session. An OAuth app's access token is limited to `oauth.getUserInfo()`.

### Personal key

For your own scripts. Make a key with `client.auth.keys.create('backup')` from a normal session; it is shown once.

```typescript
import { FiaLiClient } from '@fia-li/sdk';

const client = new FiaLiClient({ key: process.env.FIALI_KEY! });

const { items } = await client.links.list();
```

The client exchanges the key for an access token of 15 minutes on the first call and renews it by itself; parallel calls share one exchange. A key cannot manage keys, 2FA or apps, change forwarding addresses, pay or cancel a plan, submit services, delete the account or act as an administrator. After `client.auth.keys.revoke(id)` the key and its live tokens stop working at once.

### Bearer mode

The default, for servers and command line tools. Sign in like this only with your own account: never ask other people for their Fia Li password, use "Sign in with Fia Li" for them. `login`, `register` and `refresh` store the new access token in the client; you keep the refresh token.

```typescript
import { FiaLiClient } from '@fia-li/sdk';

let refreshToken: string;

const client: FiaLiClient = new FiaLiClient({
  onTokenExpired: async () => {
    const tokens = await client.auth.refresh({ refreshToken });
    if (!('accessToken' in tokens)) throw new Error('Unexpected refresh response');
    refreshToken = tokens.refreshToken;
    return tokens.accessToken;
  },
});

const result = await client.auth.login({ email: 'user@example.com', password: process.env.PASSWORD! });
if (!('accessToken' in result)) {
  throw new Error('Login needs another step: 2FA code, 2FA setup or email verification');
}
refreshToken = result.refreshToken;

const { items } = await client.mail.listMailboxes();
```

`onTokenExpired` runs when a request is answered with 401 because there is no token, or it is invalid or expired. The client then repeats the request once with the token you return. Parallel requests share one call, which has `timeout` to finish. On the same client call only `auth.refresh` or `auth.login` inside it: any other method would wait for the new token too.

### Cookie mode

For browser apps on an origin the API accepts with credentials, such as Fia Li's own site. Tokens stay in HttpOnly cookies and the client refreshes them itself. A refresh token works once, so open tabs take turns (Web Locks and a stamp in `localStorage`; where a browser has no Web Locks, two tabs refreshing at the same moment can still sign each other out). Third-party apps use "Sign in with Fia Li".

```typescript
import { FiaLiClient } from '@fia-li/sdk';

const client = new FiaLiClient({ mode: 'cookie' });
client.onAuthLost(() => location.assign('/login'));

export async function signIn(email: string, password: string, twoFactorCode?: string) {
  const result = await client.auth.login({ email, password, ...(twoFactorCode ? { twoFactorCode } : {}) });
  if ('requiresTwoFactor' in result) return 'ask-for-code';
  if ('emailNotVerified' in result) return 'ask-to-verify-email';
  if ('requires2FASetup' in result) return 'set-up-2fa';
  return result.user;
}
```

Other client options are `baseUrl` (default `https://api.fia.li`), `siteUrl` (default `https://fia.li`, for links and notes; required for them if you change `baseUrl`), `token`, `timeout` (milliseconds, default 15000) and `language` (what your interface is shown in, like `ru`: letters caused by the request come in it, in English or Russian).

### A path without a method

```typescript
import { FiaLiClient } from '@fia-li/sdk';

const client = new FiaLiClient({ token: process.env.ACCESS_TOKEN! });

const me = await client.request<{ email: string }>('GET', '/me');
```

`client.request(method, path, { query, body, timeout })` calls any path of the API with the same sign-in, renewal and errors as the methods below. The path starts with `/`.

## Modules

`getUsage()` of `mail`, `links` and `notes` tells how much of your plan is used: `{ used, limit, resetsAt }`. `limit` is -1 when there is none, and `resetsAt` is the time in UTC when the count begins anew (the number of links has no such time).

### auth

| Method | Purpose |
|---|---|
| `register(input)` | Create an account |
| `login(input)` | Sign in |
| `refresh(input?)` | Rotate tokens; `input` is needed in bearer mode |
| `logout(input?)` | Sign out; `input` is needed in bearer mode |
| `forgotPassword(input)` | Request a password reset |
| `resetPassword(input)` | Set a new password with a reset token |
| `sendVerification()` | Send the verification email |
| `confirmVerification(input)` | Verify the email with a token |
| `confirmVerificationCode(input)` | Verify the email with a code |

### auth.twoFactor

| Method | Purpose |
|---|---|
| `setup()` | Get a TOTP secret and URI |
| `verify(input)` | Confirm the code and enable 2FA |
| `disable(input)` | Disable 2FA |

### auth.sessions

| Method | Purpose |
|---|---|
| `list()` | Where you are signed in to Fia Li: `{ items: [{ id, userAgent, country, city, createdAt, lastUsedAt, current }] }` |
| `end(id)` | Sign that browser out at once |
| `history({ page?, limit? })` | Sign-ins and failed tries of the last 90 days: `{ items, total }` |

### auth.keys

| Method | Purpose |
|---|---|
| `list()` | Personal keys, without the keys themselves |
| `create(name)` | One more key (up to 10), returned once |
| `revoke(id)` | Revoke a key and end its live tokens |

### links

| Method | Purpose |
|---|---|
| `list({ page?, limit? })`, `get(id)` | Read short links, 20 on a page by default, 100 at most |
| `create({ targetUrl, slug?, title?, expiresAt? })` | Make a link; without `slug` the ending is random |
| `update(id, { targetUrl?, title?, enabled?, expiresAt? })` | Change a link. The ending stays |
| `delete(id)` | Delete a link |
| `analytics(id)` | People and clicks by day, sites they came from, countries and devices; robots apart |
| `getUsage()` | `{ links, clicks }`: links you have, clicks this month |

### notes

| Method | Purpose |
|---|---|
| `create(text, { ttlHours? })` | Encrypt a text and get `{ id, link, ttlHours, expiresAt }`, 24 hours by default |
| `exists(link)` | Is the note still there. Does not burn it |
| `open(link)` | Read the note. It burns |
| `getUsage()` | `{ notes }`: notes made today |

The text is encrypted before it is sent, and the key exists only in the `link`: Fia Li cannot read the note or show the link again. A link without its key is refused before the note is touched.

### mail

| Method | Purpose |
|---|---|
| `listMailboxes(query?)`, `getMailbox(id)` | Read masks |
| `createMailbox(input)`, `updateMailbox(id, input)`, `deleteMailbox(id)` | Manage masks |
| `listMaskDomains()` | Domains a new mask can be on, for `domain` in `createMailbox` |
| `getMailboxStats(id, days?)` | Statistics, 30 days by default |
| `getUsage()` | `{ forwards, replies, waiting, undelivered }`: letters to you and answers through masks today, how many wait to be sent, how many never arrived in 30 days |
| `listForwardAddresses()`, `addForwardAddress(input)`, `deleteForwardAddress(id)` | Manage forwarding addresses |
| `resendForwardAddressVerification(id)`, `confirmForwardAddress(token)` | Verify a forwarding address |
| `listFilters(mailboxId)`, `createFilter(mailboxId, input)` | Filters of a mask |
| `updateFilter(filterId, input)`, `deleteFilter(filterId)` | Change a filter |
| `listDomainToggles(mailboxId, query?)`, `createDomainToggle(mailboxId, input)` | Sites that write to a mask, the latest first, each with a switch |
| `updateDomainToggle(mailboxId, toggleId, input)`, `deleteDomainToggle(mailboxId, toggleId)` | Change a toggle |

### billing

| Method | Purpose |
|---|---|
| `listPlans()`, `getPlan(slug)` | Plans |
| `getSubscription()`, `getSubscriptionLimits()` | Current subscription and limits. `paused` lists paid plans that wait until the higher one ends |
| `getServiceLimits(slug)` | Your limits for a service, or `null` |
| `cancelSubscription()` | Email a cancellation code |
| `confirmCancelSubscription(input)` | Cancel with that code |
| `getPaymentProviders()`, `createPayment(input)` | Pay for a plan |
| `getCrypto()` | Your TON address, balance and what is left to pay |
| `setCryptoPlan(planSlug)` | Choose the plan paid from the balance in USDT or Toncoin; `null` stops |

### pay

Shops of a person, for their own session. The server of a shop uses `createPayments` instead.

| Method | Purpose |
|---|---|
| `listShops()`, `getShop(id)` | Your shops and whether you may make one (`open`); one shop with its keys |
| `createShop({ name, site, wallet, webhookUrl? })` | A shop with its first `key` and `webhookSecret`, both shown once |
| `updateShop(id, input)`, `deleteShop(id)` | Change, switch off (`status: 'off'`) or delete; `PAY_SHOP_BUSY` while it has open invoices |
| `createKey(shopId, name)`, `revokeKey(shopId, keyId)` | Keys of a shop, up to 5 |
| `renewWebhookSecret(shopId)`, `testWebhook(shopId)` | A new secret; a `ping` to your address and what came back |
| `listInvoices(shopId, { status?, before?, limit? })`, `getInvoice(shopId, invoiceId)` | Invoices, newest first; one with its address, payments, where they have gone (`passes`), what waits (`stuck`) and webhooks |
| `createInvoice(shopId, input)`, `cancelInvoice(shopId, invoiceId)` | Issue one by hand, cancel one |
| `cancelOpenInvoices(shopId, { since?, partly? })` | After a theft: cancel the open ones that are paid to another wallet than the shop has now (`openElsewhere` in `getShop` counts them). `since` adds all issued from that time on, `partly` those on another wallet that a part has come for (`partlyElsewhere`). Returns how many |
| `listAddresses(shopId, { search?, before?, limit? })`, `getAddress(shopId, addressId)` | Addresses of customers, newest first; one with the same details as an invoice |
| `findOtherToken(shopId, addressId, token)` | Another token sent to an address or an invoice by mistake: `{ amount, link }`, where `link` takes it out with your wallet, or `null` |
| `getCheckout(id)` | What the page of payment shows: `kind` is `invoice` or `address`. No sign-in |
| `getQuote(invoiceId, coin)` | The price of an invoice in a coin and the address to pay to. No sign-in |

### services

| Method | Purpose |
|---|---|
| `list()` | Active services |
| `get(slug)` | One service |
| `ownerCode(slug)` | Code for the `owner` field of your manifest |
| `check(input)` | Run the automatic checks without sending |
| `submit(input)`, `resubmit(id, input)` | Send a service for review, or edit an open submission |
| `submissions()`, `withdraw(id)` | Your submissions; withdraw an open one |

### user

| Method | Purpose |
|---|---|
| `getProfile()` | Profile |
| `getSubscription()` | Subscription, or `null` |
| `requestDeletion()`, `confirmDeletion(code)` | Delete the account: a code goes to the email, then everything is erased |
| `getPaymentComment(planSlug?)` | Comment to attach to a payment |

### oauth

| Method | Purpose |
|---|---|
| `token(input)` | Exchange a code or a refresh token |
| `revoke(input)` | End a session you got from `token` |
| `getUserInfo()` | User id, plus limits and email when the scopes allow |
| `getAuthorize(params)`, `authorize(input)` | Used by the consent page |
| `listUserApps()`, `createUserApp(input)` | Your OAuth apps |
| `updateUserApp(clientId, input)`, `deleteUserApp(clientId)` | Change an app |
| `regenerateUserAppSecret(clientId)` | Drop every key and issue one new |
| `getAppStats(clientId)` | How many people use an app |
| `listAppKeys(clientId)` | Keys of an app, without the keys themselves |
| `createAppKey(clientId, name)` | One more key (up to 5), returned once; use it as `client_secret` |
| `revokeAppKey(clientId, keyId)` | Revoke a key. Create the new one first to rotate without downtime |
| `listConnectedApps()`, `revokeConnectedApp(clientId)` | Apps the user has connected |
| `getScopedToken(serviceSlug)` | Token for an embedded tab; trusted origins only |

## Errors

Failed API calls throw `SdkError` with `code` (one of `SdkErrorCode`), `message`, `httpStatus` (0 if there was no response) and optional `details`. Timeouts and network failures have the code `INTERNAL_ERROR`; `isTimeout` and `isNetworkError` tell them apart, and the original error is in `cause`.

```typescript
import { FiaLiClient, SdkError } from '@fia-li/sdk';

const client = new FiaLiClient({ token: process.env.ACCESS_TOKEN! });

try {
  await client.mail.createMailbox({ mask: 'shopping', forwardTo: 'me@example.com' });
} catch (error) {
  if (!(error instanceof SdkError)) throw error;
  if (error.isValidation) console.error(error.getFieldErrors());
  else console.error(error.code, error.message);
}
```

---

## Русский

Клиент [Fia Li](https://fia.li) на TypeScript: вход людей через их аккаунт Fia Li, проверка токенов на твоём сервере и вызовы API. На этом же пакете работает сам сайт fia.li.

```bash
npm install @fia-li/sdk
# или
bun add @fia-li/sdk
```

Работает в Node 20+, Bun и Cloudflare Workers, зависимостей нет. В браузере код тоже запустится, но API отвечает только страницам fia.li и сервисам из ряда, поэтому вызывай его со своего сервера. Все методы описаны выше в английской части, а подробные руководства на русском лежат на сайте:

| Что нужно | Где читать |
|---|---|
| Кнопка "Войти через Fia Li" с пустой папки | [Быстрый старт](https://fia.li/ru/docs/quickstart) |
| Все методы, режимы клиента и ошибки | [SDK](https://fia.li/ru/docs/sdk) |
| Проверка токена на своём сервере | [Проверка токена](https://fia.li/ru/docs/verify-tokens) |
| Оплата заказов и пополнение баланса в USDT и Toncoin | [Приём оплаты](https://fia.li/ru/docs/payments) |
| Свой сервис и лимиты по тарифам | [Лимиты и манифест](https://fia.li/ru/docs/limits) |

Личный ключ для своих скриптов:

```typescript
import { FiaLiClient } from '@fia-li/sdk';

const client = new FiaLiClient({ key: process.env.FIALI_KEY! });

const { items } = await client.links.list();
const { link } = await client.notes.create('Ключ под горшком', { ttlHours: 1 });
```

Записка шифруется до отправки, а ключ есть только в ссылке: Fia Li прочитать её не может.

Этот репозиторий повторяет папку пакета из нашего основного репозитория. Issues и pull requests принимаем здесь и переносим к себе. Про дыры в безопасности пиши через [SECURITY.md](SECURITY.md).

---

## License

MIT
