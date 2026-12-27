import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime } from 'bun:test';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { verifyToken } from '../verify-token';
import { SdkErrorCode } from '../errors';

const originalFetch = globalThis.fetch;
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

function makeKey(kid: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' } };
}

function makeToken(key: { kid: string; privateKey: KeyObject }, claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'ES256', typ: 'at+jwt', kid: key.kid, ...header })}.${b64({
    iss: issuer, aud: 'photo-club', sub: 'user-in-photo-club', scopes: ['profile'], clientId: 'photo-club', exp: now + 900, ...claims,
  })}`;
  return `${body}.${sign('sha256', Buffer.from(body), { key: key.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

/* Keys are cached per issuer, so every test gets its own */
let issuer = '';
let counter = 0;
let published: unknown[] = [];
let fetchKeys: ReturnType<typeof mock>;
const key = makeKey('k1');
const options = () => ({ audience: 'photo-club', issuer });

describe('verifyToken', () => {
  beforeEach(() => {
    issuer = `https://api.test/${++counter}`;
    published = [key.jwk];
    fetchKeys = mock(async () => new Response(JSON.stringify({ keys: published })));
    globalThis.fetch = fetchKeys as unknown as typeof fetch;
  });
  afterEach(() => { globalThis.fetch = originalFetch; setSystemTime(); });

  it('returns the user and scopes of a genuine token, loading the keys once', async () => {
    const token = makeToken(key);
    const result = await verifyToken(token, options());
    await verifyToken(token, options());

    expect(result).toMatchObject({ sub: 'user-in-photo-club', scopes: ['profile'], clientId: 'photo-club' });
    expect(fetchKeys.mock.calls.map((c) => c[0])).toEqual([`${issuer}/oauth/jwks`]);
  });

  it('refuses everything that is not a live token for this app', async () => {
    const good = makeToken(key);
    const [head, , signature] = good.split('.') as [string, string, string];
    const past = Math.floor(Date.now() / 1000) - 120;
    const cases: Record<string, string> = {
      'another app': makeToken(key, { aud: 'other-app' }),
      'another issuer': makeToken(key, { iss: 'https://evil.test' }),
      expired: makeToken(key, { exp: past }),
      'no expiry': makeToken(key, { exp: undefined }),
      'changed payload': `${head}.${b64({ iss: issuer, aud: 'photo-club', sub: 'admin', scopes: [], exp: 9e9 })}.${signature}`,
      'signed by a stranger with our key id': makeToken({ kid: 'k1', privateKey: makeKey('x').privateKey }),
      'alg none': `${b64({ alg: 'none', typ: 'at+jwt', kid: 'k1' })}.${good.split('.')[1]}.`,
      'session token type': makeToken(key, {}, { typ: 'JWT' }),
      garbage: 'a.b.c',
      empty: '',
    };

    for (const [name, token] of Object.entries(cases)) {
      const error = await verifyToken(token, options()).then(() => null, (e: { code: number }) => e);
      expect({ name, code: error?.code }).toEqual({ name, code: SdkErrorCode.INVALID_TOKEN });
    }
  });

  it('does not refetch the keys for every token with an unknown key id', async () => {
    const stranger = makeKey('unknown');
    for (let i = 0; i < 5; i++) await verifyToken(makeToken(stranger), options()).catch(() => {});
    expect(fetchKeys).toHaveBeenCalledTimes(1);
  });

  it('loads the keys once for many checks at the same moment', async () => {
    await Promise.all(Array.from({ length: 50 }, () => verifyToken(makeToken(key), options())));
    expect(fetchKeys).toHaveBeenCalledTimes(1);
  });

  it('reports unreachable keys as an outage, not as a bad token, without hammering, and recovers', async () => {
    const down = mock(async () => new Response('', { status: 503 }));
    globalThis.fetch = down as unknown as typeof fetch;
    for (let i = 0; i < 5; i++) {
      await expect(verifyToken(makeToken(key), options())).rejects.toMatchObject({ code: SdkErrorCode.SERVICE_UNAVAILABLE });
    }
    expect(down).toHaveBeenCalledTimes(1);

    globalThis.fetch = fetchKeys as unknown as typeof fetch;
    setSystemTime(Date.now() + 3_000);
    expect((await verifyToken(makeToken(key), options())).sub).toBe('user-in-photo-club');
  });

  it('keeps accepting genuine tokens while the API is down, whatever forged ones arrive', async () => {
    await verifyToken(makeToken(key), options());
    globalThis.fetch = mock(async () => { throw new Error('offline'); }) as unknown as typeof fetch;

    setSystemTime(Date.now() + 11 * 60_000);
    const forged = verifyToken(makeToken(makeKey('unknown')), options()).catch((e: { code: number }) => e.code);
    const genuine = await Promise.all(Array.from({ length: 5 }, () => verifyToken(makeToken(key), options())));
    expect(genuine).toHaveLength(5);
    expect(await forged).toBe(SdkErrorCode.SERVICE_UNAVAILABLE);
  });

  it('calls an unknown key during an outage an outage, and stops trusting old keys after an hour', async () => {
    await verifyToken(makeToken(key), options());
    globalThis.fetch = mock(async () => { throw new Error('offline'); }) as unknown as typeof fetch;

    setSystemTime(Date.now() + 31_000);
    for (let i = 0; i < 2; i++) {
      await expect(verifyToken(makeToken(makeKey('k2')), options())).rejects.toMatchObject({ code: SdkErrorCode.SERVICE_UNAVAILABLE });
    }

    setSystemTime(Date.now() + 61 * 60_000);
    for (let i = 0; i < 2; i++) {
      await expect(verifyToken(makeToken(key), options())).rejects.toMatchObject({ code: SdkErrorCode.SERVICE_UNAVAILABLE });
    }
  });

  it('picks up a rotated key and survives a damaged one', async () => {
    await verifyToken(makeToken(key), options());
    const next = makeKey('k2');
    published = [{ ...key.jwk, kid: 'broken', x: '!!' }, next.jwk];

    setSystemTime(Date.now() + 31_000);
    expect((await verifyToken(makeToken(next), options())).sub).toBe('user-in-photo-club');
  });

  it('on Cloudflare Workers a check never waits for a request of another check, and still lives through an outage', async () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Cloudflare-Workers' }, configurable: true });
    try {
      /* The first request is dropped together with its fetch */
      globalThis.fetch = mock(() => new Promise(() => {})) as unknown as typeof fetch;
      void verifyToken(makeToken(key), options()).catch(() => {});
      await Bun.sleep(1);
      globalThis.fetch = fetchKeys as unknown as typeof fetch;
      expect(await Promise.race([verifyToken(makeToken(key), options()).then((t) => t.sub), Bun.sleep(500)])).toBe('user-in-photo-club');

      globalThis.fetch = mock(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
      setSystemTime(Date.now() + 11 * 60_000);
      expect((await verifyToken(makeToken(key), options())).sub).toBe('user-in-photo-club');
      setSystemTime(Date.now() + 61 * 60_000);
      await expect(verifyToken(makeToken(key), options())).rejects.toMatchObject({ code: SdkErrorCode.SERVICE_UNAVAILABLE });
    } finally {
      Object.defineProperty(globalThis, 'navigator', real);
    }
  });

  it('accepts a token with the standard claims next to ours', async () => {
    expect(await verifyToken(makeToken(key, { scope: 'profile', client_id: 'photo-club', jti: 'j1' }), options()))
      .toEqual({ sub: 'user-in-photo-club', scopes: ['profile'], clientId: 'photo-club', expiresAt: expect.any(Number) });
  });

  it('fails closed on a meaningless clock tolerance', async () => {
    await expect(verifyToken(makeToken(key), { ...options(), clockTolerance: NaN })).rejects.toMatchObject({ code: SdkErrorCode.INVALID_TOKEN });
  });
});
