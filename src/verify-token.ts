/*
 * Verifies the access tokens Fia Li gives to apps and embedded service tabs.
 * Runs on your server, needs no secret: signatures are checked with the public keys from /oauth/jwks.
 */
import { fromBase64 } from './encoding.js';
import { SdkError, SdkErrorCode } from './errors.js';
import { onWorkers } from './workers.js';

const DEFAULT_ISSUER = 'https://api.fia.li/auth';
const JWKS_TTL_MS = 10 * 60 * 1000;
const JWKS_MAX_AGE_MS = 60 * 60 * 1000;
/* An unknown key id triggers a refetch, but a stream of forged tokens must not turn into a stream of requests */
const JWKS_MIN_REFETCH_MS = 30 * 1000;
const JWKS_RETRY_AFTER_ERROR_MS = 2 * 1000;
const JWKS_TIMEOUT_MS = 5_000;

export interface VerifyTokenOptions {
  /** Who the token must be issued for: your OAuth client id, or `service:<slug>` for an embedded tab */
  audience: string;
  /** Default: https://api.fia.li/auth */
  issuer?: string;
  /** Allowed clock difference in seconds (default: 30) */
  clockTolerance?: number;
}

export interface VerifiedToken {
  /** User id. Stable for your app and different in every other app */
  sub: string;
  scopes: string[];
  /** OAuth client the token was issued to; absent for embedded tabs */
  clientId?: string;
  /** Unix time in seconds */
  expiresAt: number;
}

interface PublicJwk {
  kid?: string;
  kty?: string;
  crv?: string;
  x?: string;
  y?: string;
}

interface KeySet {
  keys: Map<string, CryptoKey>;
  fetchedAt: number;
  nextAttemptAt: number;
  failed?: boolean;
  inflight?: Promise<void> | undefined;
}

const keySets = new Map<string, KeySet>();

/**
 * Check an access token and return who it belongs to. Throws SdkError INVALID_TOKEN if it is forged, expired or
 * issued to somebody else. A token revoked by the user stays valid here until it expires (15 minutes at most);
 * call `oauth.getUserInfo()` when you need the current state.
 */
export async function verifyToken(token: string, options: VerifyTokenOptions): Promise<VerifiedToken> {
  /* Called with whatever a request brought, and a missing token must be an answer, not a crash */
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) throw invalid('Malformed token');
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];

  const header = decodeJson(headerPart);
  if (header.alg !== 'ES256' || header.typ !== 'at+jwt' || typeof header.kid !== 'string') throw invalid('Unexpected token type');

  const issuer = options.issuer ?? DEFAULT_ISSUER;
  const key = await findKey(issuer, header.kid);
  if (!key) throw invalid('Unknown signing key');

  const signed = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
  const genuine = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, decodeBase64Url(signaturePart), signed);
  if (!genuine) throw invalid('Bad signature');

  const claims = decodeJson(payloadPart);
  const now = Math.floor(Date.now() / 1000);
  const tolerance = options.clockTolerance ?? 30;

  if (claims.iss !== issuer) throw invalid('Unexpected issuer');
  if (claims.aud !== options.audience) throw invalid('Token was issued to another app');
  /* Written so that a NaN tolerance fails closed */
  if (typeof claims.exp !== 'number' || !(claims.exp + tolerance > now)) throw invalid('Token expired');
  if (typeof claims.sub !== 'string' || !Array.isArray(claims.scopes)) throw invalid('Malformed token');

  return {
    sub: claims.sub,
    scopes: claims.scopes as string[],
    ...(typeof claims.clientId === 'string' && { clientId: claims.clientId }),
    expiresAt: claims.exp,
  };
}

async function findKey(issuer: string, kid: string): Promise<CryptoKey | undefined> {
  let set = keySets.get(issuer);
  if (!set) keySets.set(issuer, set = { keys: new Map(), fetchedAt: 0, nextAttemptAt: 0 });

  const known = set.keys.get(kid);
  const age = Date.now() - set.fetchedAt;
  if (known && age < JWKS_TTL_MS) return known;

  const alone = onWorkers();
  if ((set.inflight && !alone) || Date.now() >= set.nextAttemptAt) {
    const refresh = alone ? refreshKeys(issuer, set) : (set.inflight ??= refreshKeys(issuer, set));
    /* A key we already have keeps working while the API is slow or down, but not for ever: it may have been withdrawn */
    if (known && age < JWKS_MAX_AGE_MS) {
      const settled = refresh.catch(() => {});
      if (!alone) return known;
      /* A Worker drops whatever is still running when the answer is sent */
      await settled;
    } else {
      await refresh;
    }
  } else if (set.failed && (!known || age >= JWKS_MAX_AGE_MS)) {
    throw unavailable('retrying shortly');
  }

  return set.keys.get(kid);
}

async function refreshKeys(issuer: string, set: KeySet): Promise<void> {
  try {
    set.keys = await fetchKeys(issuer);
    set.fetchedAt = Date.now();
    set.nextAttemptAt = set.fetchedAt + JWKS_MIN_REFETCH_MS;
    set.failed = false;
  } catch (error) {
    set.nextAttemptAt = Date.now() + JWKS_RETRY_AFTER_ERROR_MS;
    set.failed = true;
    throw unavailable(error instanceof Error ? error.message : 'network error', error);
  } finally {
    set.inflight = undefined;
  }
}

async function fetchKeys(issuer: string): Promise<Map<string, CryptoKey>> {
  const response = await fetch(`${issuer}/oauth/jwks`, { signal: AbortSignal.timeout(JWKS_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const body = await response.json() as { keys?: PublicJwk[] } | null;
  if (!Array.isArray(body?.keys)) throw new Error('unexpected response');

  const keys = new Map<string, CryptoKey>();
  for (const jwk of body.keys) {
    if (!jwk?.kid || jwk.kty !== 'EC' || jwk.crv !== 'P-256') continue;
    try {
      keys.set(jwk.kid, await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']));
    } catch { /* one damaged key must not take the good ones with it */ }
  }
  if (keys.size === 0) throw new Error('no usable keys');
  return keys;
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  try {
    return fromBase64(value);
  } catch {
    throw invalid('Malformed token');
  }
}

function decodeJson(part: string): Record<string, unknown> {
  const text = new TextDecoder().decode(decodeBase64Url(part));
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object') return value as Record<string, unknown>;
  } catch { /* reported below together with a non-object payload */ }
  throw invalid('Malformed token');
}

function invalid(message: string): SdkError {
  return new SdkError(SdkErrorCode.INVALID_TOKEN, message);
}

function unavailable(reason: string, cause?: unknown): SdkError {
  return new SdkError(SdkErrorCode.SERVICE_UNAVAILABLE, `Could not load Fia Li public keys: ${reason}`, 0, undefined, { cause });
}
