import { describe, expect, it, beforeEach, afterEach, mock } from 'bun:test';
import { FiaLiClient } from '../client';
import { AuthModule } from '../modules/auth';
import { MailModule } from '../modules/mail';
import { BillingModule } from '../modules/billing';
import { UserModule } from '../modules/user';
import { OAuthModule } from '../modules/oauth';
import { ServicesModule } from '../modules/services';

const originalFetch = globalThis.fetch;
let mockFetch: ReturnType<typeof mock>;

function apiSuccess(data: unknown) {
  return new Response(JSON.stringify({ status: 1, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('FiaLiClient', () => {
  beforeEach(() => {
    mockFetch = mock(() => Promise.resolve(apiSuccess({})));
    globalThis.fetch = mockFetch as any;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('construction', () => {
    it('should use default baseUrl https://api.fia.li', async () => {
      const client = new FiaLiClient();
      await client.user.getProfile();

      const [url] = mockFetch.mock.calls[0] as [string];
      expect(url).toBe('https://api.fia.li/me');
    });

    it('should accept custom baseUrl', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://custom.api' });
      await client.user.getProfile();

      const [url] = mockFetch.mock.calls[0] as [string];
      expect(url).toBe('https://custom.api/me');
    });

    it('should default to bearer mode', () => {
      const client = new FiaLiClient();
      expect(client.authMode).toBe('bearer');
    });

    it('should accept cookie mode', () => {
      const client = new FiaLiClient({ mode: 'cookie' });
      expect(client.authMode).toBe('cookie');
    });
  });

  describe('module instances', () => {
    it('does not ship the admin API', async () => {
      expect('admin' in new FiaLiClient()).toBe(false);
      expect(Object.keys(await import('../index')).filter((name) => /admin/i.test(name))).toEqual([]);
    });

    it('should expose all modules', () => {
      const client = new FiaLiClient();

      expect(client.auth).toBeInstanceOf(AuthModule);
      expect(client.mail).toBeInstanceOf(MailModule);
      expect(client.billing).toBeInstanceOf(BillingModule);
      expect(client.user).toBeInstanceOf(UserModule);
      expect(client.oauth).toBeInstanceOf(OAuthModule);
      expect(client.services).toBeInstanceOf(ServicesModule);
    });
  });

  describe('token management', () => {
    it('setToken / getToken', () => {
      const client = new FiaLiClient();

      expect(client.getToken()).toBeUndefined();
      client.setToken('test-token');
      expect(client.getToken()).toBe('test-token');
    });

    it('should use initial token in requests', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://api.test', token: 'init-token' });
      await client.user.getProfile();

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer init-token');
    });

    it('should auto-set token after bearer login', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({
          accessToken: 'new-access',
          refreshToken: 'new-refresh',
          user: { id: '1', email: 'a@b.c' },
        })),
      );

      const client = new FiaLiClient({ baseUrl: 'https://api.test' });
      await client.auth.login({ email: 'a@b.c', password: '123' });

      expect(client.getToken()).toBe('new-access');
    });

    it('should auto-set token after bearer register', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({
          accessToken: 'reg-token',
          refreshToken: 'ref',
          user: { id: '1', email: 'a@b.c' },
        })),
      );

      const client = new FiaLiClient({ baseUrl: 'https://api.test' });
      await client.auth.register({ email: 'a@b.c', password: '123' });

      expect(client.getToken()).toBe('reg-token');
    });

    it('should clear token after bearer logout', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ message: 'ok' })));

      const client = new FiaLiClient({ baseUrl: 'https://api.test', token: 'my-token' });
      await client.auth.logout({ refreshToken: 'rt' });

      expect(client.getToken()).toBeUndefined();
    });
  });

  describe('auth modes — URL routing', () => {
    it('bearer login should call /auth/login', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://api.test', mode: 'bearer' });
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiSuccess({ accessToken: 'x', refreshToken: 'y', user: {} })),
      );
      await client.auth.login({ email: 'a@b.c', password: '1' });

      const [url] = mockFetch.mock.calls[0] as [string];
      expect(url).toBe('https://api.test/auth/login');
    });

    it('cookie login should call /auth/web/login', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://api.test', mode: 'cookie' });
      await client.auth.login({ email: 'a@b.c', password: '1' });

      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.test/auth/web/login');
      expect(init.credentials).toBe('include');
    });

    it('cookie register should call /auth/web/register', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://api.test', mode: 'cookie' });
      await client.auth.register({ email: 'a@b.c', password: '1' });

      const [url] = mockFetch.mock.calls[0] as [string];
      expect(url).toBe('https://api.test/auth/web/register');
    });

    it('cookie refresh should call /auth/web/refresh', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://api.test', mode: 'cookie' });
      await client.auth.refresh();

      const [url] = mockFetch.mock.calls[0] as [string];
      expect(url).toBe('https://api.test/auth/web/refresh');
    });

    it('cookie logout should call /auth/web/logout', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://api.test', mode: 'cookie' });
      await client.auth.logout();

      const [url] = mockFetch.mock.calls[0] as [string];
      expect(url).toBe('https://api.test/auth/web/logout');
    });
  });

  describe('callbacks', () => {
    it('onServiceUnavailable should register callback', async () => {
      let called = false;
      const client = new FiaLiClient({ baseUrl: 'https://api.test' });
      client.onServiceUnavailable(() => { called = true; });

      mockFetch.mockImplementation(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({ status: 0, error: { code: 1007, message: 'Maintenance' } }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
      );

      try { await client.user.getProfile(); } catch { /* expected */ }
      expect(called).toBe(true);
    });

    it('onAuthLost should register callback', () => {
      const client = new FiaLiClient({ baseUrl: 'https://api.test', mode: 'cookie' });
      /* Just testing that the method doesn't throw */
      expect(() => client.onAuthLost(() => {})).not.toThrow();
    });
  });

  describe('request', () => {
    it('calls any path of the API with the same token, envelope and errors', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://custom.api/v1', token: 't' });
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ id: 7 })));
      expect(await client.request<{ id: number }>('GET', '/things', { query: { page: 2, search: 'a b', nothing: undefined } })).toEqual({ id: 7 });
      await client.request('PATCH', '/things/7', { body: { on: true } });
      await client.request('DELETE', '/things/7');
      expect(mockFetch.mock.calls.map(([url, init]) => [init.method, url, init.body, init.headers])).toEqual([
        ['GET', 'https://custom.api/v1/things?page=2&search=a+b', undefined, { Authorization: 'Bearer t' }],
        ['PATCH', 'https://custom.api/v1/things/7', '{"on":true}', { Authorization: 'Bearer t', 'Content-Type': 'application/json' }],
        ['DELETE', 'https://custom.api/v1/things/7', undefined, { Authorization: 'Bearer t' }],
      ]);

      mockFetch.mockImplementation(() => Promise.resolve(Response.json({ status: 0, error: { code: 1003, message: 'No' } }, { status: 404 })));
      await expect(client.request('GET', '/things/8')).rejects.toMatchObject({ code: 1003, httpStatus: 404 });
    });

    it('renews the token as every method does', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://custom.api', token: 'old', onTokenExpired: async () => 'new' });
      mockFetch.mockImplementation((_, init) => Promise.resolve(init.headers.Authorization === 'Bearer new' ? apiSuccess('in') : Response.json({ status: 0, error: { code: 2006, message: 'Expired' } }, { status: 401 })));
      expect(await client.request<string>('POST', '/things')).toBe('in');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('refuses dots in place of an id: they would name another call', async () => {
      const client = new FiaLiClient({ token: 't' });
      for (const id of ['..', '.', '']) await expect(client.oauth.revokeAppKey('my-app', id)).rejects.toMatchObject({ code: 1004 });
      await expect(client.mail.deleteMailbox('..')).rejects.toMatchObject({ code: 1004 });
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('never shows the token or the key', async () => {
      const broken = new FiaLiClient({ token: 'secret\npart' });
      const error = await broken.request('GET', '/me').catch((e) => e);
      expect(error).toMatchObject({ code: 2005 });
      expect(Bun.inspect(error)).not.toContain('secret');
      expect(mockFetch).not.toHaveBeenCalled();
      for (const client of [new FiaLiClient({ token: 'secret' }), new FiaLiClient({ key: 'flp_secret' })]) expect(Bun.inspect(client, { depth: 9 }) + JSON.stringify(client)).not.toContain('secret');
    });

    it('waits longer for one call when asked to', async () => {
      const client = new FiaLiClient({ baseUrl: 'https://custom.api', token: 't', timeout: 20 });
      mockFetch.mockImplementation((_, init) => new Promise((resolve, reject) => {
        const answer = setTimeout(() => resolve(apiSuccess('late')), 80);
        init.signal.addEventListener('abort', () => { clearTimeout(answer); reject(init.signal.reason); });
      }));
      await expect(client.request('GET', '/slow')).rejects.toMatchObject({ isTimeout: true });
      expect(await client.request<string>('GET', '/slow', { timeout: 2000 })).toBe('late');
    });

    it('does not take the token to another host', async () => {
      const client = new FiaLiClient({ token: 't' });
      for (const path of ['https://evil.test/me', '@evil.test/me', '.evil.test/me', 'me', '']) await expect(client.request('GET', path)).rejects.toThrow('starts with /');
      expect(mockFetch).not.toHaveBeenCalled();
      await client.request('GET', '//evil.test/me');
      expect(new URL(mockFetch.mock.calls[0]![0] as string).host).toBe('api.fia.li');
    });
  });

  describe('public endpoints', () => {
    it('getAnnouncement should call /public/announcement', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ enabled: false, text: '', textRu: '', type: 'info' })));
      const client = new FiaLiClient({ baseUrl: 'https://api.test' });
      const result = await client.getAnnouncement();

      const [url] = mockFetch.mock.calls[0] as [string];
      expect(url).toBe('https://api.test/public/announcement');
      expect(result).toEqual({ enabled: false, text: '', textRu: '', type: 'info' });
    });

    it('getLandingStats should call /public/landing-stats', async () => {
      const mockStats = { totalReceived: 100, totalForwarded: 50, totalBlocked: 10, totalMasks: 20, totalFilters: 5 };
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess(mockStats)));
      const client = new FiaLiClient({ baseUrl: 'https://api.test' });
      const result = await client.getLandingStats();

      const [url] = mockFetch.mock.calls[0] as [string];
      expect(url).toBe('https://api.test/public/landing-stats');
      expect(result).toEqual(mockStats);
    });
  });
});
