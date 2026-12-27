import { describe, expect, it, beforeEach, afterEach, mock } from 'bun:test';
import { SdkError, SdkErrorCode } from '../errors';
import { HttpClient } from '../http';

const originalFetch = globalThis.fetch;
let mockFetch: ReturnType<typeof mock>;

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiSuccess(data: unknown) {
  return jsonResponse({ status: 1, data }, 200);
}

function apiError(code: number, message: string, httpStatus = 400) {
  return jsonResponse({ status: 0, error: { code, message } }, httpStatus);
}

describe('HttpClient', () => {
  beforeEach(() => {
    mockFetch = mock(() => Promise.resolve(apiSuccess({})));
    globalThis.fetch = mockFetch as any;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('request building', () => {
    it('should build correct GET URL', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      await http.get('/users');

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.test/users');
      expect(init.method).toBe('GET');
    });

    it('should strip trailing slash from baseUrl', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test/' });
      await http.get('/users');

      const [url] = mockFetch.mock.calls[0] as [string];
      expect(url).toBe('https://api.test/users');
    });

    it('should append query params to GET', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      await http.get('/items', { page: 1, limit: 10 });

      const [url] = mockFetch.mock.calls[0] as [string];
      const parsed = new URL(url);
      expect(parsed.searchParams.get('page')).toBe('1');
      expect(parsed.searchParams.get('limit')).toBe('10');
    });

    it('should skip null and undefined query params', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      await http.get('/items', { page: 1, filter: undefined, sort: null });

      const [url] = mockFetch.mock.calls[0] as [string];
      const parsed = new URL(url);
      expect(parsed.searchParams.get('page')).toBe('1');
      expect(parsed.searchParams.has('filter')).toBe(false);
      expect(parsed.searchParams.has('sort')).toBe(false);
    });

    it('should build correct POST with JSON body', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      await http.post('/users', { email: 'a@b.c' });

      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.test/users');
      expect(init.method).toBe('POST');
      expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
      expect(init.body).toBe(JSON.stringify({ email: 'a@b.c' }));
    });

    it('should build POST without body when undefined', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      await http.post('/action');

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(init.body).toBeUndefined();
    });

    it('should build correct PATCH', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      await http.patch('/users/1', { name: 'new' });

      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.test/users/1');
      expect(init.method).toBe('PATCH');
      expect(init.body).toBe(JSON.stringify({ name: 'new' }));
    });

    it('should build correct DELETE', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      await http.delete('/users/1');

      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.test/users/1');
      expect(init.method).toBe('DELETE');
    });
  });

  describe('bearer mode', () => {
    it('should add Authorization header when token is set', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test', token: 'my-jwt' });
      await http.get('/me');

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer my-jwt');
    });

    it('should NOT add Authorization header when no token', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      await http.get('/public');

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['Authorization']).toBeUndefined();
    });

    it('should NOT set credentials: include', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test', mode: 'bearer' });
      await http.get('/me');

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(init.credentials).toBeUndefined();
    });
  });

  describe('cookie mode', () => {
    it('should set credentials: include', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test', mode: 'cookie' });
      await http.get('/me');

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(init.credentials).toBe('include');
    });

    it('should NOT add Authorization header even with token', async () => {
      const http = new HttpClient({ baseUrl: 'https://api.test', mode: 'cookie', token: 'x' });
      await http.get('/me');

      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['Authorization']).toBeUndefined();
    });
  });

  describe('token management', () => {
    it('setToken / getToken', () => {
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      expect(http.getToken()).toBeUndefined();

      http.setToken('abc');
      expect(http.getToken()).toBe('abc');

      http.setToken(undefined);
      expect(http.getToken()).toBeUndefined();
    });

    it('authMode getter', () => {
      expect(new HttpClient({ baseUrl: 'x' }).authMode).toBe('bearer');
      expect(new HttpClient({ baseUrl: 'x', mode: 'cookie' }).authMode).toBe('cookie');
    });
  });

  describe('response parsing', () => {
    it('should unwrap API success response and return data', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiSuccess({ id: 1, name: 'test' })));
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      const result = await http.get<{ id: number; name: string }>('/items/1');

      expect(result).toEqual({ id: 1, name: 'test' });
    });

    it('should handle raw (non-ApiResult) JSON response with ok status', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(jsonResponse({ sub: 'user-1', email: 'a@b.c' }, 200)),
      );
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      const result = await http.get<{ sub: string }>('/userinfo');

      expect(result).toEqual({ sub: 'user-1', email: 'a@b.c' } as { sub: string });
    });
  });

  describe('error handling', () => {
    it('should throw SdkError on API error response', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiError(SdkErrorCode.NOT_FOUND, 'User not found', 404)),
      );
      const http = new HttpClient({ baseUrl: 'https://api.test' });

      try {
        await http.get('/users/999');
        expect(true).toBe(false);
      } catch (err) {
        expect(err).toBeInstanceOf(SdkError);
        const sdkErr = err as SdkError;
        expect(sdkErr.code).toBe(SdkErrorCode.NOT_FOUND);
        expect(sdkErr.message).toBe('User not found');
        expect(sdkErr.httpStatus).toBe(404);
      }
    });

    it('should throw INTERNAL_ERROR on non-JSON response', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(
          new Response('<!DOCTYPE html><html></html>', {
            status: 502,
            headers: { 'Content-Type': 'text/html' },
          }),
        ),
      );
      const http = new HttpClient({ baseUrl: 'https://api.test' });

      try {
        await http.get('/fail');
        expect(true).toBe(false);
      } catch (err) {
        expect(err).toBeInstanceOf(SdkError);
        const sdkErr = err as SdkError;
        expect(sdkErr.code).toBe(SdkErrorCode.INTERNAL_ERROR);
        expect(sdkErr.message).toContain('Non-JSON response');
      }
    });

    it('should throw INTERNAL_ERROR on network error', async () => {
      mockFetch.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
      const http = new HttpClient({ baseUrl: 'https://api.test' });

      try {
        await http.get('/fail');
        expect(true).toBe(false);
      } catch (err) {
        expect(err).toBeInstanceOf(SdkError);
        const sdkErr = err as SdkError;
        expect(sdkErr.code).toBe(SdkErrorCode.INTERNAL_ERROR);
        expect(sdkErr.message).toBe('Failed to fetch');
      }
    });

    it('should throw INTERNAL_ERROR with "Request timed out" on timeout', async () => {
      mockFetch.mockImplementation((_url: string, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          /* Simulate abort event from AbortController */
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      });

      const http = new HttpClient({ baseUrl: 'https://api.test', timeout: 50 });

      try {
        await http.get('/slow');
        expect(true).toBe(false);
      } catch (err) {
        expect(err).toBeInstanceOf(SdkError);
        const sdkErr = err as SdkError;
        expect(sdkErr.code).toBe(SdkErrorCode.INTERNAL_ERROR);
        expect(sdkErr.message).toBe('Request timed out');
      }
    });

    it('should throw on raw non-ok non-ApiResult response', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(jsonResponse({ message: 'gateway error' }, 502)),
      );
      const http = new HttpClient({ baseUrl: 'https://api.test' });

      try {
        await http.get('/fail');
        expect(true).toBe(false);
      } catch (err) {
        expect(err).toBeInstanceOf(SdkError);
        const sdkErr = err as SdkError;
        expect(sdkErr.code).toBe(SdkErrorCode.INTERNAL_ERROR);
        expect(sdkErr.httpStatus).toBe(502);
      }
    });
  });

  describe('SERVICE_UNAVAILABLE callback', () => {
    it('should call onServiceUnavailable callback on 503', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiError(SdkErrorCode.SERVICE_UNAVAILABLE, 'Maintenance', 503)),
      );

      let called = false;
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      http.setOnServiceUnavailable(() => { called = true; });

      try {
        await http.get('/health');
      } catch { /* expected */ }

      expect(called).toBe(true);
    });
  });

  describe('callback subscriptions (unsubscribe)', () => {
    it('supports multiple independent subscribers; unsubscribe removes only its own', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiError(SdkErrorCode.SERVICE_UNAVAILABLE, 'Maintenance', 503)),
      );

      let a = 0;
      let b = 0;
      const http = new HttpClient({ baseUrl: 'https://api.test' });
      http.setOnServiceUnavailable(() => { a++; });
      const unsubB = http.setOnServiceUnavailable(() => { b++; });
      unsubB();

      try { await http.get('/health'); } catch { /* expected */ }

      expect(a).toBe(1);
      expect(b).toBe(0);
    });

    it('setOnAuthLost unsubscribe stops the callback from firing', async () => {
      mockFetch.mockImplementation((url: string) => {
        if (typeof url === 'string' && url.includes('/auth/web/refresh')) {
          return Promise.resolve(jsonResponse({ error: { message: 'gone' } }, 401));
        }
        return Promise.resolve(apiError(SdkErrorCode.UNAUTHORIZED, 'No auth', 401));
      });

      let count = 0;
      const http = new HttpClient({ baseUrl: 'https://api.test', mode: 'cookie' });
      const unsubscribe = http.setOnAuthLost(() => { count++; });
      unsubscribe();

      try { await http.get('/me'); } catch { /* expected */ }

      expect(count).toBe(0);
    });
  });

  describe('auto-retry 401 — bearer mode', () => {
    it('should call onTokenExpired and retry with new token', async () => {
      let callCount = 0;
      mockFetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(apiError(SdkErrorCode.INVALID_TOKEN, 'Token expired', 401));
        }
        return Promise.resolve(apiSuccess({ ok: true }));
      });

      const http = new HttpClient({
        baseUrl: 'https://api.test',
        token: 'old-token',
        onTokenExpired: async () => 'new-token',
      });

      const result = await http.get<{ ok: boolean }>('/me');

      expect(result).toEqual({ ok: true });
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(http.getToken()).toBe('new-token');

      /* Second call should use the new token */
      const [, secondInit] = mockFetch.mock.calls[1] as [string, RequestInit];
      expect((secondInit.headers as Record<string, string>)['Authorization']).toBe('Bearer new-token');
    });

    it('fails instead of waiting for itself when the refresh token is rejected too', async () => {
      mockFetch.mockImplementation(() => Promise.resolve(apiError(SdkErrorCode.INVALID_TOKEN, 'Token expired', 401)));
      const http: HttpClient = new HttpClient({
        baseUrl: 'https://api.test',
        token: 'old',
        onTokenExpired: () => http.post<string>('/auth/refresh', { refreshToken: 'dead' }),
      });

      const outcome = Promise.race([http.get('/me').catch((e: SdkError) => e.code), Bun.sleep(500).then(() => 'hung')]);
      expect(await outcome).toBe(SdkErrorCode.INVALID_TOKEN);
    });

    it('should throw if no onTokenExpired callback in bearer mode', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiError(SdkErrorCode.INVALID_TOKEN, 'Token expired', 401)),
      );

      const http = new HttpClient({ baseUrl: 'https://api.test', token: 'old' });

      try {
        await http.get('/me');
        expect(true).toBe(false);
      } catch (err) {
        expect(err).toBeInstanceOf(SdkError);
        expect((err as SdkError).code).toBe(SdkErrorCode.INVALID_TOKEN);
      }
    });

    it('should not infinite loop — retry only once', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve(apiError(SdkErrorCode.INVALID_TOKEN, 'Token expired', 401)),
      );

      const http = new HttpClient({
        baseUrl: 'https://api.test',
        token: 'old',
        onTokenExpired: async () => 'still-bad',
      });

      try {
        await http.get('/me');
        expect(true).toBe(false);
      } catch (err) {
        expect(err).toBeInstanceOf(SdkError);
        /* First call + one retry = 2 calls total */
        expect(mockFetch).toHaveBeenCalledTimes(2);
      }
    });

    it('should also retry on TOKEN_EXPIRED code', async () => {
      let callCount = 0;
      mockFetch.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(apiError(SdkErrorCode.TOKEN_EXPIRED, 'Expired', 401));
        }
        return Promise.resolve(apiSuccess({ ok: true }));
      });

      const http = new HttpClient({
        baseUrl: 'https://api.test',
        token: 'old',
        onTokenExpired: async () => 'new',
      });

      const result = await http.get<{ ok: boolean }>('/me');
      expect(result).toEqual({ ok: true });
    });
  });

  describe('auto-retry 401 — cookie mode', () => {
    it('should call /auth/web/refresh and retry', async () => {
      let callCount = 0;
      mockFetch.mockImplementation((url: string) => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(apiError(SdkErrorCode.UNAUTHORIZED, 'No auth', 401));
        }
        if (typeof url === 'string' && url.includes('/auth/web/refresh')) {
          return Promise.resolve(jsonResponse({ status: 1, data: { message: 'ok' } }, 200));
        }
        return Promise.resolve(apiSuccess({ profile: true }));
      });

      const http = new HttpClient({ baseUrl: 'https://api.test', mode: 'cookie' });
      const result = await http.get<{ profile: boolean }>('/me');

      expect(result).toEqual({ profile: true });
      /* 1 original + 1 refresh + 1 retry = 3 */
      expect(mockFetch).toHaveBeenCalledTimes(3);

      /* Verify refresh call used credentials: include */
      const refreshCall = mockFetch.mock.calls[1] as [string, RequestInit];
      expect(refreshCall[0]).toBe('https://api.test/auth/web/refresh');
      expect(refreshCall[1].credentials).toBe('include');
      expect(refreshCall[1].method).toBe('POST');
    });

    it('should call onAuthLost when refresh fails', async () => {
      let authLostCalled = false;
      let callCount = 0;
      mockFetch.mockImplementation((url: string) => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve(apiError(SdkErrorCode.UNAUTHORIZED, 'No auth', 401));
        }
        if (typeof url === 'string' && url.includes('/auth/web/refresh')) {
          return Promise.resolve(jsonResponse({ error: { message: 'Session expired' } }, 401));
        }
        return Promise.resolve(apiSuccess({}));
      });

      const http = new HttpClient({ baseUrl: 'https://api.test', mode: 'cookie' });
      http.setOnAuthLost(() => { authLostCalled = true; });

      try {
        await http.get('/me');
        expect(true).toBe(false);
      } catch (err) {
        expect(err).toBeInstanceOf(SdkError);
        expect(authLostCalled).toBe(true);
      }
    });
  });
});
