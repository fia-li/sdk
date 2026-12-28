/*
 * Sign-in for a site as a whole: the way to Fia Li, the way back and the session. Everything is kept in two encrypted cookies,
 * so there is nothing to store. Works wherever there are Request and Response: Bun, Deno, Workers, Node, most frameworks.
 */
import { FiaLiClient } from './client.js';
import { fromBase64, toBase64Url } from './encoding.js';
import { SdkError, SdkErrorCode } from './errors.js';
import { createSignIn } from './sign-in.js';
import type { TokenResponse } from './types/index.js';
import { verifyToken } from './verify-token.js';

const WAY_SECONDS = 10 * 60;
const WEEK_SECONDS = 7 * 24 * 60 * 60;
const IV_BYTES = 12;
/* It can be guessed at home from any cookie of the site, as fast as a computer can */
const LEAST_SECRET = 32;
/* A cookie has 4096 bytes for everything */
const LONGEST_WAY_BACK = 2000;

export interface LoginOptions {
  clientId: string;
  /** A key of the app, for your server only. Whoever has it can make a session of anybody, unless there is a `secret`: replace a leaked one at once */
  clientSecret: string;
  /** Exactly as registered for the app: https, or http on localhost. `finish` answers there */
  redirectUri: string;
  /** Space separated (default: `profile`) */
  scope?: string;
  /**
   * How long a person stays signed in, in seconds (default: 7 days). There is no list of sessions: a stolen cookie works until then.
   * If you must be able to end a session from afar, keep your own and take only `user` from `finish`
   */
  lifetime?: number;
  /** Encrypts the cookies (default: the client secret): 32 random characters or more, `openssl rand -base64 32`. A new one signs everybody out */
  secret?: string;
  /** Name of the cookie (default: `fiali`). On https it gets the prefix `__Host-`, so that no neighbour on a subdomain can set it */
  cookie?: string;
  /** Default: https://fia.li */
  siteUrl?: string;
  /** Default: https://api.fia.li */
  baseUrl?: string;
  /** Who signs the tokens (default: `baseUrl` with /auth) */
  issuer?: string;
}

export interface LoginUser {
  /** Stable for your app and different in every other app */
  id: string;
}

export type LoginResult =
  /** `response` starts the session and leads to where the person was going */
  | { ok: true; user: LoginUser; tokens: TokenResponse; response: Response }
  /**
   * `stale`: begun long ago, in another browser or in another tab. `refused`: the person pressed "No". `failed`: Fia Li gave no
   * token, see `error`. Show a link to begin again. Do not call `start` by yourself: without cookies it would go round for ever
   */
  | { ok: false; reason: 'stale' | 'refused' | 'failed'; error?: SdkError };

export interface Login {
  /** Sends the person to Fia Li. `returnTo` is a path on your site to come back to */
  start(returnTo?: string): Promise<Response>;
  /** For the request that comes to `redirectUri`. Give `response` back to the browser: the session is in it */
  finish(request: Request): Promise<LoginResult>;
  /** Who is signed in, or undefined */
  user(request: Request): Promise<LoginUser | undefined>;
  /** Signs the person out of this browser, unless another site has sent them here to do just that */
  end(request: Request, returnTo?: string): Response;
}

interface Way {
  state: string;
  codeVerifier: string;
  returnTo: string;
}

export function createLogin(options: LoginOptions): Login {
  const { clientId, clientSecret, redirectUri, siteUrl } = options;
  if (!clientId || !clientSecret) throw wrong('createLogin needs clientId and clientSecret');
  if (options.secret !== undefined && options.secret.length < LEAST_SECRET) throw wrong(`secret must be at least ${LEAST_SECRET} random characters`);
  const { origin, protocol, hostname } = new URL(redirectUri);
  const isLocal = protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(hostname);
  if (protocol !== 'https:' && !isLocal) throw wrong('redirectUri must be https, or http on localhost');
  /* The cookies of two apps with one secret are different too */
  const secret = `${clientId}\n${options.secret ?? clientSecret}`;
  const baseUrl = (options.baseUrl ?? 'https://api.fia.li').replace(/\/$/, '');
  const issuer = options.issuer ?? `${baseUrl}/auth`;
  const lifetime = options.lifetime ?? WEEK_SECONDS;
  const session = (isLocal ? '' : '__Host-') + (options.cookie ?? 'fiali');
  /* Not every browser takes a Secure cookie from http://localhost */
  const setCookie = (name: string, value: string, seconds: number) => `${name}=${value}; Path=/; HttpOnly;${isLocal ? '' : ' Secure;'} SameSite=Lax; Max-Age=${seconds}`;
  const way = `${session}_way`;

  return {
    async start(returnTo) {
      const { url, state, codeVerifier } = await createSignIn({
        clientId, redirectUri, ...(options.scope && { scope: options.scope }), ...(siteUrl && { siteUrl }),
      });
      const value = await seal(secret, way, { state, codeVerifier, returnTo: onOwnSite(returnTo, origin) } satisfies Way, WAY_SECONDS);
      return redirect(url, setCookie(way, value, WAY_SECONDS));
    },

    async finish(request) {
      const query = new URL(request.url).searchParams;
      const begun = await open<Way>(secret, way, readCookie(request, way));
      if (!begun || query.get('state') !== begun.state) return { ok: false, reason: 'stale' };
      const code = query.get('code');
      if (!code) return { ok: false, reason: 'refused' };
      try {
        const tokens = await new FiaLiClient({ baseUrl }).oauth.token({
          grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, client_secret: clientSecret, code_verifier: begun.codeVerifier,
        });
        const { sub } = await verifyToken(tokens?.access_token, { audience: clientId, issuer });
        const user: LoginUser = { id: sub };
        const response = redirect(begun.returnTo, setCookie(way, '', 0), setCookie(session, await seal(secret, session, user, lifetime), lifetime));
        return { ok: true, user, tokens, response };
      } catch (error) {
        if (error instanceof SdkError) return { ok: false, reason: 'failed', error };
        throw error;
      }
    },

    async user(request) {
      const known = await open<LoginUser>(secret, session, readCookie(request, session));
      return known && { id: known.id };
    },

    end(request, returnTo) {
      return redirect(onOwnSite(returnTo, origin), ...(isFromElsewhere(request, origin) ? [] : [setCookie(session, '', 0)]));
    },
  };
}

const wrong = (message: string) => new SdkError(SdkErrorCode.VALIDATION_ERROR, message);

/* The whole address and not a path: `/.//evil.example` becomes `//evil.example` once it is folded, and that is another site */
function onOwnSite(path: string | undefined, origin: string): string {
  const url = path?.startsWith('/') && URL.canParse(path, origin) ? new URL(path, origin) : undefined;
  return url?.origin === origin && url.href.length <= LONGEST_WAY_BACK ? url.href : `${origin}/`;
}

/* Origin is only for old browsers: under `Referrer-Policy: no-referrer` it is null even for a form of the site itself */
function isFromElsewhere(request: Request, origin: string): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site !== null) return site !== 'same-origin' && site !== 'none';
  const from = request.headers.get('origin');
  return from !== null && from !== origin;
}

function redirect(location: string, ...cookies: string[]): Response {
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { status: 303, headers });
}

/* Not trim(): it also cuts a no-break space, and `\xA0__Host-…` is a name any subdomain may set */
function readCookie(request: Request, name: string): string | undefined {
  const cookies = (request.headers.get('cookie') ?? '').split(';').map((cookie) => cookie.replace(/^[ \t]+|[ \t]+$/g, ''));
  return cookies.find((cookie) => cookie.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function keyOf(secret: string): Promise<CryptoKey> {
  const text = new TextEncoder();
  const source = await crypto.subtle.importKey('raw', text.encode(secret), 'HKDF', false, ['deriveKey']);
  const recipe = { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: text.encode('fia-li login cookies') };
  return crypto.subtle.deriveKey(recipe, source, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/* The name of the cookie is sealed in too: one cookie cannot be put in the place of the other */
const how = (name: string, iv: Uint8Array<ArrayBuffer>) => ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(name) });

async function seal(secret: string, name: string, data: object, seconds: number): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plain = new TextEncoder().encode(JSON.stringify({ data, until: Date.now() + seconds * 1000 }));
  const sealed = new Uint8Array(await crypto.subtle.encrypt(how(name, iv), await keyOf(secret), plain));
  return `${toBase64Url(iv)}.${toBase64Url(sealed)}`;
}

/** Undefined for a cookie that is not ours, is changed or too old: to the site all of them mean "nobody" */
async function open<T>(secret: string, name: string, value: string | undefined): Promise<T | undefined> {
  const [iv, sealed] = value?.split('.') ?? [];
  if (!iv || !sealed) return undefined;
  const key = await keyOf(secret);
  try {
    const plain = await crypto.subtle.decrypt(how(name, fromBase64(iv)), key, fromBase64(sealed));
    const { data, until } = JSON.parse(new TextDecoder().decode(plain)) as { data: T; until: number };
    return until > Date.now() ? data : undefined;
  } catch {
    return undefined;
  }
}
