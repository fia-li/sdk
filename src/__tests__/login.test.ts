import { afterEach, beforeEach, expect, it, setSystemTime } from 'bun:test';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createLogin, type LoginOptions } from '../login';

const originalFetch = globalThis.fetch;
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256', use: 'sig' };
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/* Keys are cached per issuer, so every test gets its own */
const KEY = 'flk_0123456789abcdef0123456789abcdef';
let baseUrl = '';
let counter = 0;
let asked: Record<string, string>[] = [];
let answer: () => Response;

function tokenFor(sub: string, audience = 'photo-club') {
  const body = `${b64({ alg: 'ES256', typ: 'at+jwt', kid: 'k1' })}.${b64({ iss: `${baseUrl}/auth`, aud: audience, sub, scopes: ['profile'], exp: Math.floor(Date.now() / 1000) + 900 })}`;
  return `${body}.${sign('sha256', Buffer.from(body), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}
/* As the live server answers to JSON: in the wrapper */
const gives = (token: string) => () => Response.json({ status: 1, data: { access_token: token, token_type: 'Bearer', expires_in: 900, refresh_token: 'r' } });

beforeEach(() => {
  baseUrl = `https://api.test-${++counter}.example`;
  asked = [];
  answer = gives(tokenFor('anna-here'));
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).endsWith('/oauth/jwks')) return Response.json({ keys: [jwk] });
    asked.push(JSON.parse(String(init?.body)) as Record<string, string>);
    return answer();
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = originalFetch; setSystemTime(); });

const site = (more: Partial<LoginOptions> = {}) =>
  createLogin({ clientId: 'photo-club', clientSecret: KEY, redirectUri: 'https://club.example/callback', baseUrl, ...more });

/** A browser that keeps cookies the way browsers do */
function browser() {
  const jar = new Map<string, string>();
  return {
    jar,
    keep(response: Response) {
      for (const line of response.headers.getSetCookie()) {
        const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;
        if (/Max-Age=0$/.test(line)) jar.delete(name!);
        else jar.set(name!, value!);
      }
      return response;
    },
    ask: (address: string) => new Request(address, { headers: { cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; ') } }),
  };
}
type Browser = ReturnType<typeof browser>;

async function goAndReturn(login: ReturnType<typeof site>, one: Browser, returnTo?: string, query = 'code=c1') {
  const state = new URL(one.keep(await login.start(returnTo)).headers.get('location')!).searchParams.get('state');
  return login.finish(one.ask(`https://club.example/callback?${query}&state=${state}`));
}

it('signs a person in, remembers them and forgets them', async () => {
  const [login, one] = [site(), browser()];
  const begun = await login.start('/photos?page=2');
  expect([begun.status, begun.headers.get('cache-control')]).toEqual([303, 'no-store']);
  for (const line of begun.headers.getSetCookie()) expect(line).toMatch(/; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/);

  const done = await goAndReturn(login, one, '/photos?page=2');
  if (!done.ok) throw new Error(done.reason);
  expect([done.user, done.tokens.refresh_token]).toEqual([{ id: 'anna-here' }, 'r']);
  expect(asked[0]).toMatchObject({ grant_type: 'authorization_code', code: 'c1', client_id: 'photo-club', client_secret: KEY, redirect_uri: 'https://club.example/callback' });
  expect(asked[0]!.code_verifier).toMatch(/^[\w-]{43}$/);
  expect(done.response.headers.get('location')).toBe('https://club.example/photos?page=2');

  one.keep(done.response);
  expect([...one.jar.keys()]).toEqual(['__Host-fiali']);
  expect(await login.user(one.ask('https://club.example/'))).toEqual({ id: 'anna-here' });
  for (const foreign of [{ origin: 'https://evil.example' }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site', origin: 'https://club.example' }]) expect(login.end(new Request('https://club.example/logout', { headers: foreign })).headers.getSetCookie()).toEqual([]);
  one.keep(login.end(new Request('https://club.example/logout', { method: 'POST', headers: { origin: 'null', 'sec-fetch-site': 'same-origin' } }), '/bye'));
  expect(await login.user(one.ask('https://club.example/'))).toBeUndefined();
});

it('does not finish what was begun in another browser, long ago, or not at all', async () => {
  const [login, anna, eve] = [site(), browser(), browser()];
  eve.keep(await login.start());
  const foreign = new URL((await login.start()).headers.get('location')!).searchParams.get('state');
  for (const one of [anna, eve]) expect(await login.finish(one.ask(`https://club.example/callback?code=c&state=${foreign}`))).toEqual({ ok: false, reason: 'stale' });
  expect(await login.finish(eve.ask('https://club.example/callback?code=c'))).toEqual({ ok: false, reason: 'stale' });

  const state = new URL(anna.keep(await login.start()).headers.get('location')!).searchParams.get('state');
  setSystemTime(Date.now() + 601_000);
  expect(await login.finish(anna.ask(`https://club.example/callback?code=c&state=${state}`))).toEqual({ ok: false, reason: 'stale' });
  expect(asked).toEqual([]);
});

it('tells a refusal of the person from a failure of ours', async () => {
  expect(await goAndReturn(site(), browser(), '/', 'error=access_denied')).toEqual({ ok: false, reason: 'refused' });

  answer = () => Response.json({ status: 0, error: { code: 5004, message: 'Invalid code' } }, { status: 400 });
  expect(await goAndReturn(site(), browser())).toMatchObject({ ok: false, reason: 'failed', error: { code: 5004 } });
  for (const strange of [gives(tokenFor('anna-elsewhere', 'other-app')), () => Response.json({ status: 1, data: null }), () => new Response('<html>', { status: 502 })]) {
    answer = strange;
    expect(await goAndReturn(site(), browser())).toMatchObject({ ok: false, reason: 'failed' });
  }
});

it('believes only a cookie it has made for this very purpose', async () => {
  const [login, one] = [site(), browser()];
  one.keep(await login.start());
  const way = one.jar.get('__Host-fiali_way')!;
  const done = await goAndReturn(login, one);
  if (!done.ok) throw new Error(done.reason);
  one.keep(done.response);
  const good = one.jar.get('__Host-fiali')!;
  const who = (value: string, with_ = login) => with_.user(new Request('https://club.example/', { headers: { cookie: `a=1; __Host-fiali=${value}` } }));

  expect(await who(good)).toEqual({ id: 'anna-here' });
  /* A neighbour on a subdomain can set this name, and the browser may send it first */
  const beside = new Request('https://club.example/', { headers: { cookie: `\xA0__Host-fiali=${good}` } });
  expect(await login.user(beside)).toBeUndefined();
  const last = good.at(-3) === 'A' ? 'B' : 'A';
  for (const bad of [way, '', '.', 'a.b', '%%.%%', good.slice(0, -4), `${good.slice(0, -3)}${last}${good.slice(-2)}`, btoa('{"id":"admin"}')]) expect(await who(bad)).toBeUndefined();
  expect(await who(good, site({ secret: 'another-secret-of-32-characters-!' }))).toBeUndefined();
  expect(await who(good, site({ clientSecret: 'a new key', secret: KEY }))).toEqual({ id: 'anna-here' });
  expect(await who(good, site({ clientId: 'another-app' }))).toBeUndefined();
  setSystemTime(Date.now() + 7 * 86_400_000 + 1000);
  expect(await who(good)).toBeUndefined();
});

it('leads back only to the site itself', async () => {
  const ends = (path?: string) => site().end(new Request('https://club.example/logout'), path).headers.get('location');
  expect([ends(), ends('/a/b?c=1#d'), ends('/..//x')]).toEqual(['https://club.example/', 'https://club.example/a/b?c=1#d', 'https://club.example//x']);
  for (const bad of ['//evil.example', '/\\evil.example', '/\t/evil.example', 'https://evil.example', 'javascript:alert(1)', 'evil', '', '//', '/\\', '//[', `/${'a'.repeat(2100)}`]) expect(ends(bad)).toBe('https://club.example/');
  expect(ends('/.//evil.example')).toBe('https://club.example//evil.example');
});

it('needs the id and a key', () => {
  expect(() => site({ clientSecret: '' })).toThrow('clientSecret');
  expect(() => site({ clientId: '' })).toThrow('clientId');
  for (const secret of ['', 'photoclub']) expect(() => site({ secret })).toThrow('32');
  for (const redirectUri of ['http://club.example/callback', 'http://localhost.evil.example/cb', 'myapp://callback']) expect(() => site({ redirectUri })).toThrow('https');
});

it('works on localhost without https, in any browser', async () => {
  const login = site({ redirectUri: 'http://localhost:3000/callback' });
  const [cookie] = (await login.start()).headers.getSetCookie();
  expect(cookie).toMatch(/^fiali_way=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600$/);
});
