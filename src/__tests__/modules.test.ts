import { describe, expect, it, beforeEach, afterEach, mock } from 'bun:test';
import { FiaLiClient } from '../client';

const originalFetch = globalThis.fetch;
let mockFetch: ReturnType<typeof mock>;
let client: FiaLiClient;

function apiSuccess(data: unknown) {
  return new Response(JSON.stringify({ status: 1, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Helper to extract request info from the last fetch call.
 */
function lastCall() {
  const calls = mockFetch.mock.calls;
  const [url, init] = calls[calls.length - 1] as [string, RequestInit];
  return {
    url,
    method: init.method ?? 'GET',
    body: init.body ? JSON.parse(init.body as string) : undefined,
    headers: init.headers as Record<string, string>,
  };
}

describe('SDK Modules', () => {
  beforeEach(() => {
    mockFetch = mock(() => Promise.resolve(apiSuccess({})));
    globalThis.fetch = mockFetch as any;
    client = new FiaLiClient({ baseUrl: 'https://api.test', token: 'test-jwt' });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  /* ================================================================
   * AuthModule
   * ================================================================ */
  describe('AuthModule', () => {
    it('register — POST /auth/register', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ accessToken: 'at', refreshToken: 'rt', user: { id: '1' } })),
      );
      await client.auth.register({ email: 'a@b.c', password: 'pass123' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/register');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ email: 'a@b.c', password: 'pass123' });
    });

    it('login — POST /auth/login', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ accessToken: 'at', refreshToken: 'rt', user: { id: '1' } })),
      );
      await client.auth.login({ email: 'a@b.c', password: 'pass' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/login');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ email: 'a@b.c', password: 'pass' });
    });

    it('login — should handle 2FA response (no token auto-set)', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ requiresTwoFactor: true, tempToken: 'temp-123' })),
      );

      const result = await client.auth.login({ email: 'a@b.c', password: 'p' });
      expect((result as any).requiresTwoFactor).toBe(true);
      /* Token should NOT be set when 2FA is required */
      expect(client.getToken()).toBe('test-jwt');
    });

    it('register — should NOT set token on emailNotVerified response', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ emailNotVerified: true, email: 'a@b.c' })),
      );

      const result = await client.auth.register({ email: 'a@b.c', password: 'pass123' });
      expect((result as any).emailNotVerified).toBe(true);
      /* No accessToken in the response → existing token must be left untouched */
      expect(client.getToken()).toBe('test-jwt');
    });

    it('refresh — POST /auth/refresh', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ accessToken: 'new-at', refreshToken: 'new-rt' })),
      );
      await client.auth.refresh({ refreshToken: 'old-rt' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/refresh');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ refreshToken: 'old-rt' });
    });

    it('logout — POST /auth/logout', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ message: 'Logged out' })));
      await client.auth.logout({ refreshToken: 'rt' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/logout');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ refreshToken: 'rt' });
    });

    it('forgotPassword — POST /auth/password/forgot', async () => {
      await client.auth.forgotPassword({ email: 'a@b.c' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/password/forgot');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ email: 'a@b.c' });
    });

    it('resetPassword — POST /auth/password/reset', async () => {
      await client.auth.resetPassword({ token: 'tok', password: 'new123' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/password/reset');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ token: 'tok', password: 'new123' });
    });

    it('sendVerification — POST /auth/verify/send', async () => {
      await client.auth.sendVerification();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/verify/send');
      expect(req.method).toBe('POST');
    });

    it('confirmVerification — POST /auth/verify/confirm', async () => {
      await client.auth.confirmVerification({ token: 'verify-tok' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/verify/confirm');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ token: 'verify-tok' });
    });

    it('confirmVerificationCode — POST /auth/verify/confirm-code', async () => {
      await client.auth.confirmVerificationCode({ code: '123456' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/verify/confirm-code');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ code: '123456' });
    });
  });

  /* ================================================================
   * TwoFactorModule
   * ================================================================ */
  describe('TwoFactorModule', () => {
    it('setup — GET /auth/2fa/setup', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ secret: 'ABCD', qrCode: 'data:image...' })),
      );
      await client.auth.twoFactor.setup();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/2fa/setup');
      expect(req.method).toBe('GET');
    });

    it('verify — POST /auth/2fa/verify', async () => {
      await client.auth.twoFactor.verify({ password: 'Correct-Horse-1', code: '123456', secret: 'JBSWY3DPEHPK3PXP' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/2fa/verify');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ password: 'Correct-Horse-1', code: '123456', secret: 'JBSWY3DPEHPK3PXP' });
    });

    it('disable — POST /auth/2fa/disable', async () => {
      await client.auth.twoFactor.disable({ password: 'mypass123', code: '654321' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/auth/2fa/disable');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ password: 'mypass123', code: '654321' });
    });
  });

  /* ================================================================
   * MailModule
   * ================================================================ */
  describe('MailModule', () => {
    it('listMailboxes — GET /mail/mailboxes', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ items: [], total: 0 })),
      );
      await client.mail.listMailboxes();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes');
      expect(req.method).toBe('GET');
    });

    it('listMailboxes with query — GET /mail/mailboxes?page=2&limit=5', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ items: [], total: 0 })),
      );
      await client.mail.listMailboxes({ page: 2, limit: 5 } as any);

      const [url] = mockFetch.mock.calls[0] as [string];
      const parsed = new URL(url);
      expect(parsed.searchParams.get('page')).toBe('2');
      expect(parsed.searchParams.get('limit')).toBe('5');
    });

    it('getMailbox — GET /mail/mailboxes/:id', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ id: 'mb-1' })));
      await client.mail.getMailbox('mb-1');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes/mb-1');
      expect(req.method).toBe('GET');
    });

    it('getUsage — GET /mail/usage', async () => {
      const today = { used: 12, limit: 50, resetsAt: '2026-12-29T00:00:00.000Z' };
      const usage = { forwards: today, replies: { ...today, used: 0 }, waiting: 2, undelivered: 1 };
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess(usage)));
      expect(await client.mail.getUsage()).toEqual(usage);
      expect(lastCall()).toMatchObject({ url: 'https://api.test/mail/usage', method: 'GET' });
    });

    it('createMailbox — POST /mail/mailboxes', async () => {
      await client.mail.createMailbox({ mask: 'hello', forwardTo: 'a@b.c' } as any);
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes');
      expect(req.method).toBe('POST');
      expect(req.body.mask).toBe('hello');
    });

    it('updateMailbox — PATCH /mail/mailboxes/:id', async () => {
      await client.mail.updateMailbox('mb-1', { forwardTo: 'new@b.c' } as any);
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes/mb-1');
      expect(req.method).toBe('PATCH');
      expect(req.body.forwardTo).toBe('new@b.c');
    });

    it('listMaskDomains — GET /mail/domains', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ items: ['fia.li'] })));
      expect((await client.mail.listMaskDomains()).items).toEqual(['fia.li']);
      expect(lastCall().url).toBe('https://api.test/mail/domains');
    });

    it('deleteMailbox — DELETE /mail/mailboxes/:id', async () => {
      await client.mail.deleteMailbox('mb-1');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes/mb-1');
      expect(req.method).toBe('DELETE');
    });

    it('listFilters — GET /mail/mailboxes/:id/filters', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ items: [] })));
      await client.mail.listFilters('mb-1');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes/mb-1/filters');
      expect(req.method).toBe('GET');
    });

    it('createFilter — POST /mail/mailboxes/:id/filters', async () => {
      await client.mail.createFilter('mb-1', { type: 'sender', value: '*@spam.com', action: 'reject' } as any);
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes/mb-1/filters');
      expect(req.method).toBe('POST');
      expect(req.body.type).toBe('sender');
    });

    it('updateFilter — PATCH /mail/filters/:id', async () => {
      await client.mail.updateFilter('f-1', { action: 'drop' } as any);
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/filters/f-1');
      expect(req.method).toBe('PATCH');
    });

    it('deleteFilter — DELETE /mail/filters/:id', async () => {
      await client.mail.deleteFilter('f-1');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/filters/f-1');
      expect(req.method).toBe('DELETE');
    });

    it('listDomainToggles — GET /mail/mailboxes/:id/domains', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ items: [], total: 0 })),
      );
      await client.mail.listDomainToggles('mb-1');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes/mb-1/domains');
      expect(req.method).toBe('GET');
    });

    it('createDomainToggle — POST /mail/mailboxes/:id/domains', async () => {
      await client.mail.createDomainToggle('mb-1', { domain: 'spam.com', enabled: false } as any);
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes/mb-1/domains');
      expect(req.method).toBe('POST');
      expect(req.body.domain).toBe('spam.com');
    });

    it('updateDomainToggle — PATCH /mail/mailboxes/:id/domains/:toggleId', async () => {
      await client.mail.updateDomainToggle('mb-1', 'dt-1', { enabled: true } as any);
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes/mb-1/domains/dt-1');
      expect(req.method).toBe('PATCH');
    });

    it('deleteDomainToggle — DELETE /mail/mailboxes/:id/domains/:toggleId', async () => {
      await client.mail.deleteDomainToggle('mb-1', 'dt-1');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/mail/mailboxes/mb-1/domains/dt-1');
      expect(req.method).toBe('DELETE');
    });
  });

  /* ================================================================
   * BillingModule
   * ================================================================ */
  describe('BillingModule', () => {
    it('listPlans — GET /billing/plans', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ items: [] })));
      await client.billing.listPlans();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/billing/plans');
      expect(req.method).toBe('GET');
    });

    it('getPlan — GET /billing/plans/:slug', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ slug: 'pro' })));
      await client.billing.getPlan('pro');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/billing/plans/pro');
      expect(req.method).toBe('GET');
    });

    it('getSubscription — GET /billing/subscription', async () => {
      await client.billing.getSubscription();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/billing/subscription');
      expect(req.method).toBe('GET');
    });

    it('getSubscriptionLimits — GET /billing/subscription/limits', async () => {
      await client.billing.getSubscriptionLimits();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/billing/subscription/limits');
      expect(req.method).toBe('GET');
    });

    it('cancelSubscription — POST /billing/subscription/cancel', async () => {
      await client.billing.cancelSubscription();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/billing/subscription/cancel');
      expect(req.method).toBe('POST');
    });

    it('getServiceLimits — GET /billing/subscription/services/:slug/limits', async () => {
      await client.billing.getServiceLimits('redirects');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/billing/subscription/services/redirects/limits');
      expect(req.method).toBe('GET');
    });

    it('getPaymentProviders — GET /billing/payment/providers', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ providers: [] })));
      await client.billing.getPaymentProviders();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/billing/payment/providers');
      expect(req.method).toBe('GET');
    });

    it('createPayment — POST /billing/payment/create', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ redirectUrl: 'https://boosty.to/x', message: 'go' })),
      );
      const result = await client.billing.createPayment({ planSlug: 'pro', provider: 'boosty' });
      const req = lastCall();

      expect(req.url).toBe('https://api.test/billing/payment/create');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({ planSlug: 'pro', provider: 'boosty' });
      expect((result as { redirectUrl: string }).redirectUrl).toBe('https://boosty.to/x');
    });
  });

  /* ================================================================
   * UserModule
   * ================================================================ */
  describe('UserModule', () => {
    it('getProfile — GET /me', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ id: '1', email: 'a@b.c' })));
      await client.user.getProfile();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/me');
      expect(req.method).toBe('GET');
    });

    it('getSubscription — GET /me/subscription', async () => {
      await client.user.getSubscription();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/me/subscription');
      expect(req.method).toBe('GET');
    });

    it('getPaymentComment without planSlug — GET /me/payment-comment', async () => {
      await client.user.getPaymentComment();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/me/payment-comment');
      expect(req.method).toBe('GET');
    });

    it('getPaymentComment with planSlug — GET /me/payment-comment/:slug', async () => {
      await client.user.getPaymentComment('pro');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/me/payment-comment/pro');
      expect(req.method).toBe('GET');
    });
  });

  /* ================================================================
   * ServicesModule
   * ================================================================ */
  describe('ServicesModule', () => {
    it('list — GET /registry/services', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ items: [] })));
      await client.services.list();
      const req = lastCall();

      expect(req.url).toBe('https://api.test/registry/services');
      expect(req.method).toBe('GET');
    });

    it('get — GET /registry/services/:slug', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ slug: 'redirects' })));
      await client.services.get('redirects');
      const req = lastCall();

      expect(req.url).toBe('https://api.test/registry/services/redirects');
      expect(req.method).toBe('GET');
    });

    it('should encode special characters in slug', async () => {
      await client.services.get('my service');
      const req = lastCall();
      expect(req.url).toBe('https://api.test/registry/services/my%20service');
    });
  });

  /* ================================================================
   * All modules — Authorization header
   * ================================================================ */
  it('personal keys, deletion of the account, revocation and statistics of an app', async () => {
    const credentials = { client_id: 'a', client_secret: 's' };
    await client.auth.keys.list();
    await client.auth.keys.create('backup');
    await client.auth.keys.revoke('k/1');
    await client.auth.sessions.list();
    await client.auth.sessions.end('s/1');
    await client.auth.sessions.history({ page: 2, limit: 20 });
    await client.user.requestDeletion();
    await client.user.confirmDeletion('123456');
    await client.oauth.revoke({ token: 'rt', ...credentials });
    await client.oauth.getAppStats('a');
    expect(mockFetch.mock.calls.map(([url, init]) => [init.method, new URL(url).pathname, init.body && JSON.parse(init.body)])).toEqual([
      ['GET', '/auth/keys', undefined],
      ['POST', '/auth/keys', { name: 'backup' }],
      ['DELETE', '/auth/keys/k%2F1', undefined],
      ['GET', '/auth/sessions', undefined],
      ['DELETE', '/auth/sessions/s%2F1', undefined],
      ['GET', '/auth/sign-ins', undefined],
      ['POST', '/me/deletion', undefined],
      ['POST', '/me/deletion/confirm', { code: '123456' }],
      ['POST', '/auth/oauth/revoke', { token: 'rt', ...credentials }],
      ['GET', '/auth/oauth/apps/a/stats', undefined],
    ]);
  });

  describe('Authorization header', () => {
    it('should include Bearer token in all requests', async () => {
      await client.user.getProfile();
      await client.billing.listPlans();
      await client.mail.listMailboxes();

      for (let i = 0; i < mockFetch.mock.calls.length; i++) {
        const [, init] = mockFetch.mock.calls[i] as [string, RequestInit];
        expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer test-jwt');
      }
    });
  });
});
