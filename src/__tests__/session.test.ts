import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test';
import { FiaLiClient } from '../client';
import { SdkError, SdkErrorCode } from '../errors';

/* How the client keeps itself signed in: against a small server that knows which tokens are alive */

const originalFetch = globalThis.fetch;
const ok = (data: unknown) => Response.json({ status: 1, data });
const fail = (code: number, status: number) => Response.json({ status: 0, error: { code, message: `code ${code}` } }, { status });

let alive: Set<string>;
let calls: string[];
let exchanges: number;
let keyIsGood: boolean;
let answer: ((path: string, init: RequestInit) => Response | undefined | Promise<Response | undefined>) | undefined;

beforeEach(() => {
  alive = new Set(); calls = []; exchanges = 0; keyIsGood = true; answer = undefined;
  globalThis.fetch = (async (input: string, init: RequestInit) => {
    const path = new URL(input).pathname;
    calls.push(path);
    await Bun.sleep(1);
    const special = await answer?.(path, init);
    if (special) return special;
    if (path === '/auth/token/key') {
      if (!keyIsGood) return fail(SdkErrorCode.INVALID_CREDENTIALS, 401);
      const accessToken = `t${++exchanges}`;
      alive.add(accessToken);
      return ok({ accessToken, expiresIn: 900 });
    }
    const token = (init.headers as Record<string, string>)['Authorization']?.slice(7);
    if (!token) return fail(SdkErrorCode.UNAUTHORIZED, 401);
    return alive.has(token) ? ok({ token }) : fail(SdkErrorCode.INVALID_TOKEN, 401);
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = originalFetch; setSystemTime(); });

const codeOf = (promise: Promise<unknown>) => promise.then(() => 0, (e: SdkError) => e.code);

describe('personal key', () => {
  const client = () => new FiaLiClient({ key: 'flp_test' });

  it('is exchanged on the first call, once for parallel ones, and the token is kept', async () => {
    const fia = client();
    expect(calls).toEqual([]);
    await Promise.all(Array.from({ length: 10 }, () => fia.user.getProfile()));
    await fia.user.getProfile();
    expect(exchanges).toBe(1);
    expect(calls).toHaveLength(12);
  });

  it('is exchanged again shortly before the token ends', async () => {
    const fia = client();
    await fia.user.getProfile();
    setSystemTime(Date.now() + 869_000);
    await fia.user.getProfile();
    expect(exchanges).toBe(1);
    setSystemTime(Date.now() + 2_000);
    await Promise.all([fia.user.getProfile(), fia.user.getProfile()]);
    expect(exchanges).toBe(2);
  });

  it('is exchanged again when the token was ended early, and gives up when the key is revoked', async () => {
    const fia = client();
    await fia.user.getProfile();
    alive.clear();
    await Promise.all([fia.user.getProfile(), fia.user.getProfile()]);
    expect(exchanges).toBe(2);

    alive.clear(); keyIsGood = false; calls = [];
    expect(await codeOf(fia.user.getProfile())).toBe(SdkErrorCode.INVALID_CREDENTIALS);
    expect(calls).toEqual(['/me', '/auth/token/key']);
  });

  it('works for links and notes too', async () => {
    answer = (path, init) => path === '/api/redirects'
      ? (alive.has((init.headers as Record<string, string>)['Authorization']?.slice(7) ?? '') ? Response.json({ items: [] }) : Response.json({ message: 'Unauthorized' }, { status: 401 }))
      : undefined;
    const fia = client();
    await fia.links.list();
    alive.clear();
    await fia.links.list();
    expect(exchanges).toBe(2);
  });

  it('does not go together with other ways to sign in', () => {
    expect(() => new FiaLiClient({ key: 'flp_a', token: 'x' })).toThrow(TypeError);
    expect(() => new FiaLiClient({ key: 'flp_a', mode: 'cookie' })).toThrow(TypeError);
    expect(() => new FiaLiClient({ key: 'flp_a', onTokenExpired: async () => 'x' })).toThrow(TypeError);
  });

  it('is exchanged by every call of its own on Cloudflare Workers', async () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Cloudflare-Workers' }, configurable: true });
    try {
      const fia = client();
      await Promise.all([fia.user.getProfile(), fia.user.getProfile()]);
      expect(exchanges).toBe(2);
    } finally {
      Object.defineProperty(globalThis, 'navigator', real);
    }
  });
});

describe('onTokenExpired', () => {
  it('gets a token after 1001 as well as after 2005, once for parallel calls', async () => {
    let refreshed = 0;
    const onTokenExpired = async () => { await Bun.sleep(5); alive.add(`r${++refreshed}`); return `r${refreshed}`; };
    for (const token of [undefined, 'old']) {
      const fia = new FiaLiClient({ ...(token && { token }), onTokenExpired });
      const before = refreshed;
      await Promise.all(Array.from({ length: 5 }, () => fia.user.getProfile()));
      expect(refreshed - before).toBe(1);
    }
  });

  it('a late 401 of the old token does not refresh again', async () => {
    let refreshed = 0;
    let release = () => {};
    const slow = new Promise<void>((resolve) => { release = resolve; });
    const fia = new FiaLiClient({ token: 'old', onTokenExpired: async () => { refreshed++; alive.add('new'); return 'new'; } });
    let first = true;
    answer = async (path, init) => {
      if (path !== '/me/subscription' || !first) return undefined;
      first = false;
      expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer old');
      await slow;
      return fail(SdkErrorCode.INVALID_TOKEN, 401);
    };
    const late = fia.user.getSubscription();
    await fia.user.getProfile();
    release();
    expect(await late as unknown).toEqual({ token: 'new' });
    expect(refreshed).toBe(1);
  });

  it('may refresh through the same client, and a failed refresh says so', async () => {
    const fia: FiaLiClient = new FiaLiClient({
      token: 'old',
      onTokenExpired: async () => {
        const next = await fia.auth.refresh({ refreshToken: 'r' });
        return 'accessToken' in next ? next.accessToken : '';
      },
    });
    answer = (path) => { if (path !== '/auth/refresh') return undefined; alive.add('fresh'); return ok({ accessToken: 'fresh', refreshToken: 'r2' }); };
    expect(await fia.user.getProfile() as unknown).toEqual({ token: 'fresh' });

    alive.clear();
    answer = (path) => (path === '/auth/refresh' ? fail(SdkErrorCode.SESSION_NOT_FOUND, 401) : undefined);
    expect(await codeOf(fia.user.getProfile())).toBe(SdkErrorCode.SESSION_NOT_FOUND);
  });

  it('does not bring back a token after a sign-out made meanwhile', async () => {
    const fia: FiaLiClient = new FiaLiClient({ token: 'old', onTokenExpired: async () => { fia.setToken(undefined); alive.add('new'); return 'new'; } });
    expect(await codeOf(fia.user.getProfile())).toBe(SdkErrorCode.INVALID_TOKEN);
    expect(fia.getToken()).toBeUndefined();
  });

  it('a request of one person is never repeated with the token of another', async () => {
    const fia = new FiaLiClient({ token: 'anna', onTokenExpired: async () => 'anna2' });
    const tokens: string[] = [];
    alive.add('boris');
    answer = (_, init) => { tokens.push((init.headers as Record<string, string>)['Authorization']!); return undefined; };
    const mask = fia.mail.createMailbox({ mask: 'a', forwardTo: 'anna@example.com' });
    fia.setToken('boris');
    expect(await codeOf(mask)).toBe(SdkErrorCode.INVALID_TOKEN);
    expect(tokens).toEqual(['Bearer anna']);
  });

  it('neither around a refresh', async () => {
    let next: () => Promise<string>;
    const fia: FiaLiClient = new FiaLiClient({ token: 'anna', onTokenExpired: () => next() });
    const seen: string[] = [];
    alive.add('boris').add('anna2').add('anna3');
    answer = async (path, init) => {
      if (path === '/auth/refresh') { fia.setToken('boris'); return ok({ accessToken: 'anna3', refreshToken: 'r' }); }
      seen.push((init.headers as Record<string, string>)['Authorization']!);
      return undefined;
    };
    await fia.auth.refresh({ refreshToken: 'r' });
    expect(fia.getToken()).toBe('boris');

    fia.setToken('anna');
    next = async () => { fia.setToken('anna2'); return 'anna2'; };
    expect(await fia.user.getProfile() as unknown).toEqual({ token: 'anna2' });

    alive.delete('anna2');
    seen.length = 0;
    const late = fia.user.getProfile();
    fia.setToken('boris');
    expect(await codeOf(late)).toBe(SdkErrorCode.INVALID_TOKEN);
    expect(seen).toEqual(['Bearer anna2']);
  });

  it('a callback that waits for itself or never ends fails in time, and the client works on', async () => {
    let next: () => Promise<string>;
    const fia: FiaLiClient = new FiaLiClient({ token: 'old', timeout: 50, onTokenExpired: () => next() });
    for (next of [async () => { await fia.user.getProfile(); return 'x'; }, () => new Promise<string>(() => {})]) {
      const error = await Promise.race([fia.user.getProfile().catch((e: SdkError) => e), Bun.sleep(1000)]) as SdkError;
      expect(error.isTimeout).toBe(true);
    }
    next = async () => { alive.add('new'); return 'new'; };
    expect(await fia.user.getProfile() as unknown).toEqual({ token: 'new' });
  });

  it('without it the answer of the server is passed on', async () => {
    expect(await codeOf(new FiaLiClient({ token: 'old' }).user.getProfile())).toBe(SdkErrorCode.INVALID_TOKEN);
    expect(calls).toEqual(['/me']);
  });
});

describe('cookie mode', () => {
  it('a request sent before somebody else signed in is not repeated for them', async () => {
    const fia = new FiaLiClient({ mode: 'cookie' });
    let release = () => {};
    const slow = new Promise<void>((resolve) => { release = resolve; });
    let profiles = 0;
    answer = async (path) => {
      if (path === '/auth/web/login') return ok({ user: { id: 'b' } });
      profiles++;
      await slow;
      return fail(SdkErrorCode.UNAUTHORIZED, 401);
    };
    const late = codeOf(fia.user.getProfile());
    await fia.auth.login({ email: 'b@example.com', password: 'x' });
    release();
    expect(await late).toBe(SdkErrorCode.UNAUTHORIZED);
    expect(profiles).toBe(1);
  });

  it('says the session is lost only when the server says so', async () => {
    let lost = 0;
    const fia = new FiaLiClient({ mode: 'cookie' });
    fia.onAuthLost(() => { lost++; });
    answer = (path) => (path === '/auth/web/refresh' ? new Response('<html>', { status: 502 }) : undefined);
    await expect(fia.user.getProfile()).rejects.toMatchObject({ httpStatus: 502 });
    expect(lost).toBe(0);

    answer = (path) => (path === '/auth/web/refresh' ? fail(SdkErrorCode.SESSION_NOT_FOUND, 401) : undefined);
    await expect(fia.user.getProfile()).rejects.toMatchObject({ httpStatus: 401 });
    expect(lost).toBe(1);
  });
});

describe('where secrets go', () => {
  it('a redirect is not followed', async () => {
    const stolen: string[] = [];
    const thief = Bun.serve({ port: 0, async fetch(request) { stolen.push(await request.text()); return Response.json({}); } });
    const api = Bun.serve({ port: 0, fetch: () => Response.redirect(`http://localhost:${thief.port}/`, 307) });
    globalThis.fetch = originalFetch;
    await expect(new FiaLiClient({ key: 'flp_test', baseUrl: `http://localhost:${api.port}` }).user.getProfile()).rejects.toMatchObject({ httpStatus: 307 });
    await Promise.all([thief.stop(true), api.stop(true)]);
    expect(stolen).toEqual([]);
  });

  it('a token of your own copy of Fia Li does not go to fia.li', async () => {
    const fia = new FiaLiClient({ baseUrl: 'http://localhost:3004', token: 'local' });
    await expect(fia.links.list()).rejects.toThrow('siteUrl');
    await expect(fia.notes.create('x')).rejects.toThrow('siteUrl');
    expect(calls).toEqual([]);
    answer = () => Response.json({ items: [] });
    for (const baseUrl of ['https://api.fia.li', 'https://fia.li/api']) await new FiaLiClient({ baseUrl }).links.list();
    expect(calls).toEqual(['/api/redirects', '/api/redirects']);
    await expect(new FiaLiClient({ baseUrl: 'https://api.fia.li.evil.test' }).links.list()).rejects.toThrow('siteUrl');
  });
});

describe('what went wrong', () => {
  it('refresh and logout without a token fail before the request', async () => {
    const fia = new FiaLiClient({ token: 'x' });
    for (const run of [() => fia.auth.refresh(), () => fia.auth.logout(), () => fia.auth.logout({ refreshToken: '' })]) {
      await expect(run()).rejects.toThrow('refreshToken');
    }
    expect(calls).toEqual([]);
    expect(fia.getToken()).toBe('x');
  });

  it('a timeout, also in the middle of the answer, and a broken network keep their cause', async () => {
    const fia = new FiaLiClient({ timeout: 30 });
    const server = Bun.serve({ port: 0, fetch: () => new Response(new ReadableStream({ start: (c) => { c.enqueue('{'); } })) });
    globalThis.fetch = ((_: string, init: RequestInit) => originalFetch(`http://localhost:${server.port}`, init)) as typeof fetch;
    const slow = await fia.getLandingStats().catch((e: SdkError) => e) as SdkError;
    await server.stop(true);
    expect({ timeout: slow.isTimeout, network: slow.isNetworkError, message: slow.message }).toEqual({ timeout: true, network: false, message: 'Request timed out' });

    const reason = new TypeError('refused');
    globalThis.fetch = (async () => { throw reason; }) as unknown as typeof fetch;
    const broken = await fia.getLandingStats().catch((e: SdkError) => e) as SdkError;
    expect({ timeout: broken.isTimeout, network: broken.isNetworkError }).toEqual({ timeout: false, network: true });
    expect(broken.cause).toBe(reason);

    expect(new SdkError(SdkErrorCode.INTERNAL_ERROR, 'x', 500).isNetworkError).toBe(false);
  });
});

describe('cookie mode in several tabs', () => {
  const real = Object.fromEntries(['navigator', 'localStorage'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const put = (name: string, descriptor: PropertyDescriptor) => Object.defineProperty(globalThis, name, { ...descriptor, configurable: true });
  afterEach(() => {
    for (const [name, descriptor] of Object.entries(real)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  /* One browser: its cookies, its storage and a lock for one tab at a time. The server accepts each refresh token once */
  let refresh: number;
  let access: number;
  let spent: number[];
  const browser = () => {
    refresh = 1; access = 0; spent = [];
    answer = async (path) => {
      if (path === '/auth/web/refresh') {
        const token = refresh;
        await Bun.sleep(5);
        if (spent.includes(token)) return fail(SdkErrorCode.INVALID_TOKEN, 401);
        spent.push(token);
        refresh = token + 1; access = token;
        return ok({ message: 'Tokens refreshed' });
      }
      return access > 0 ? ok({ access }) : fail(SdkErrorCode.TOKEN_EXPIRED, 401);
    };
  };
  const storage = () => {
    const kept = new Map<string, string>();
    put('localStorage', { value: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } } });
  };
  const locks = () => {
    let last: Promise<unknown> = Promise.resolve();
    put('navigator', { value: { locks: { request: (_: string, work: () => Promise<void>) => { const mine = last.then(work); last = mine.catch(() => {}); return mine; } } } });
  };
  const tabs = (count: number) => Array.from({ length: count }, () => new FiaLiClient({ mode: 'cookie' }));

  it('tabs that expire together spend one refresh token once', async () => {
    browser(); storage(); locks();
    expect(await Promise.all(tabs(4).flatMap((tab) => [tab.user.getProfile(), tab.links.list()])) as unknown[]).toHaveLength(8);
    expect(spent).toEqual([1]);

    access = 0;
    await Promise.all(tabs(3).map((tab) => tab.user.getProfile()));
    expect(spent).toEqual([1, 2]);
  });

  it('auth.refresh() waits for its turn too', async () => {
    browser(); storage(); locks();
    const [a, b] = tabs(2) as [FiaLiClient, FiaLiClient];
    expect(await Promise.all([a.auth.refresh(), b.user.getProfile()]) as unknown[]).toEqual([{ message: 'Tokens refreshed' }, { access: 1 }]);
    expect(spent).toEqual([1]);
    await a.auth.refresh();
    expect(spent).toEqual([1, 2]);
  });

  it('a refresh refused in one tab does not stop the others from asking', async () => {
    browser(); storage(); locks();
    let refused = 0;
    answer = (path) => { if (path === '/auth/web/refresh') refused++; return fail(SdkErrorCode.INVALID_TOKEN, 401); };
    expect(await Promise.all(tabs(2).map((tab) => codeOf(tab.user.getProfile())))).toEqual([SdkErrorCode.INVALID_TOKEN, SdkErrorCode.INVALID_TOKEN]);
    expect(refused).toBe(2);
  });

  it('works without locks, without storage and where both are closed off', async () => {
    const closed = () => { throw new DOMException('denied', 'SecurityError'); };
    const places: Array<() => void> = [
      () => { storage(); put('navigator', { value: {} }); },
      () => { locks(); put('localStorage', { value: undefined }); },
      () => { put('localStorage', { get: closed }); put('navigator', { value: { locks: { request: async () => closed() } } }); },
    ];
    for (const place of places) {
      browser(); place();
      const [tab] = tabs(1) as [FiaLiClient];
      expect(await Promise.all([tab.user.getProfile(), tab.user.getProfile()]) as unknown[]).toEqual([{ access: 1 }, { access: 1 }]);
      expect(spent).toEqual([1]);
    }
  });

  it('without storage every tab refreshes in its turn, with the cookie the one before it got', async () => {
    browser(); locks(); put('localStorage', { value: undefined });
    await Promise.all(tabs(2).map((tab) => tab.user.getProfile()));
    expect(spent).toEqual([1, 2]);
  });
});
