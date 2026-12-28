import { SdkError, SdkErrorCode } from './errors.js';
import type { ApiErrorResponse, ApiResult } from './types/common.js';
import { inTurn } from './tabs.js';
import { onWorkers } from './workers.js';

export type AuthMode = 'bearer' | 'cookie';

export interface HttpClientOptions {
  baseUrl: string;
  siteUrl?: string;
  token?: string;
  key?: string;
  timeout?: number;
  mode?: AuthMode;
  language?: string;
  onTokenExpired?: () => Promise<string>;
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  /** `undefined` and `null` are left out */
  query?: Record<string, unknown> | undefined;
  /** Sent as JSON */
  body?: unknown;
  /** Milliseconds, instead of the timeout of the client */
  timeout?: number | undefined;
}

interface Call extends RequestOptions {
  method: HttpMethod;
  path: string;
}

const KEY_EXCHANGE = '/auth/token/key';
/* These get or end a token themselves: renewing one for them would wait for itself */
const NO_RENEWAL = new Set([
  KEY_EXCHANGE, '/auth/login', '/auth/register', '/auth/refresh', '/auth/web/login', '/auth/web/register', '/auth/web/refresh',
  '/auth/oauth/token', '/auth/oauth/revoke',
]);
const RENEWABLE_CODES = new Set<number>([SdkErrorCode.UNAUTHORIZED, SdkErrorCode.INVALID_TOKEN, SdkErrorCode.TOKEN_EXPIRED]);
const RENEW_BEFORE_EXPIRY_MS = 30_000;

export class HttpClient {
  /* Truly private: a client printed to a log must not show them */
  #token: string | undefined;
  readonly #key: string | undefined;
  private readonly baseUrl: string;
  private readonly _siteUrl: string | undefined;
  private readonly timeout: number;
  private readonly _mode: AuthMode;
  private readonly language: string | undefined;
  private readonly onTokenExpired: (() => Promise<string>) | undefined;
  /* With a personal key: when to exchange it again */
  private renewAt = 0;
  /* Grows with every new token, so a late 401 is not taken for a problem of the token that replaced it */
  private generation = 0;
  /* Grows when the token was set from outside: it may be another person, and their token must not repeat this request */
  private identity = 0;
  private renewal: Promise<string | undefined> | null = null;
  private readonly serviceUnavailableCallbacks = new Set<() => void>();
  private readonly authLostCallbacks = new Set<() => void>();

  constructor(options: HttpClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this._siteUrl = options.siteUrl?.replace(/\/$/, '');
    this.#token = options.token;
    this.#key = options.key;
    this.timeout = options.timeout ?? 15_000;
    this._mode = options.mode ?? 'bearer';
    this.language = options.language;
    this.onTokenExpired = options.onTokenExpired;
  }

  /** Register callback for SERVICE_UNAVAILABLE (503) — global maintenance detection. Returns an unsubscribe fn. */
  setOnServiceUnavailable(cb: () => void): () => void {
    this.serviceUnavailableCallbacks.add(cb);
    return () => { this.serviceUnavailableCallbacks.delete(cb); };
  }

  /** Register callback for auth loss — fires when token refresh fails (session gone, etc.). Returns an unsubscribe fn. */
  setOnAuthLost(cb: () => void): () => void {
    this.authLostCallbacks.add(cb);
    return () => { this.authLostCallbacks.delete(cb); };
  }

  get authMode(): AuthMode {
    return this._mode;
  }

  /** Links and notes live on the site. Another API address without its site must not send its tokens to fia.li */
  get siteUrl(): string {
    if (this._siteUrl === undefined) throw new SdkError(SdkErrorCode.VALIDATION_ERROR, 'With your own baseUrl pass siteUrl too: links and notes live there');
    return this._siteUrl;
  }

  setToken(token: string | undefined): void {
    this.identity++;
    this.replaceToken(token);
  }

  /** Takes the answer of a refresh started now, unless somebody signs in or out before it comes */
  refreshedToken(): (token: string) => void {
    const { identity } = this;
    return (token) => { if (identity === this.identity) this.replaceToken(token); };
  }

  /* A new token of the same person */
  private replaceToken(token: string | undefined): void {
    this.#token = token;
    this.renewAt = 0;
    this.generation++;
  }

  getToken(): string | undefined {
    return this.#token;
  }

  /* A path belongs to baseUrl; a full address is used as it is */
  async get<T>(path: string, query?: Record<string, unknown>): Promise<T> {
    return this.request<T>({ method: 'GET', path, query });
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>({ method: 'POST', path, body });
  }

  async patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>({ method: 'PATCH', path, body });
  }

  async delete<T>(path: string): Promise<T> {
    return this.request<T>({ method: 'DELETE', path });
  }

  async request<T>(call: Call, isRetry = false): Promise<T> {
    const renewable = !NO_RENEWAL.has(call.path)
      && (this._mode === 'cookie' || this.#key !== undefined || this.onTokenExpired !== undefined);
    if (renewable && this.#key !== undefined && Date.now() >= this.renewAt) await this.renew();

    const { generation, identity } = this, token = this.#token;
    const { response, json } = await this.send(call);
    const error = readError(response, json, token !== undefined);

    if (!error) return (isEnvelope(json) ? json.data : json) as T;

    if (renewable && !isRetry && response.status === 401 && RENEWABLE_CODES.has(error.code)) {
      const renewed = generation === this.generation ? await this.renew() : undefined;
      /* A callback may sign in on this client itself: the token it returned is its answer to this request */
      if (identity === this.identity || (renewed !== undefined && renewed === this.#token)) return this.request<T>(call, true);
    }
    if (isEnvelope(json) && error.code === SdkErrorCode.SERVICE_UNAVAILABLE) {
      this.serviceUnavailableCallbacks.forEach(cb => cb());
    }
    throw error;
  }

  private async send({ method, path, query, body, timeout }: Call): Promise<{ response: Response; json: unknown }> {
    /* Node puts a header it refuses into the text of its error, and that text reaches logs */
    if (this.#token !== undefined && /[^\x21-\x7e]/.test(this.#token)) throw new SdkError(SdkErrorCode.INVALID_TOKEN, 'The token has characters a token cannot have, a line break for example');
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.language) headers['Accept-Language'] = this.language;
    if (this._mode === 'bearer' && this.#token) headers['Authorization'] = `Bearer ${this.#token}`;

    try {
      const response = await fetch(this.buildUrl(path, query), {
        method,
        headers,
        signal: AbortSignal.timeout(timeout ?? this.timeout),
        /* The API never redirects, and a followed one would carry the body with its secrets elsewhere */
        redirect: 'manual',
        ...(body !== undefined && { body: JSON.stringify(body) }),
        /* Cookie mode: browser sends HttpOnly cookies automatically */
        ...(this._mode === 'cookie' && { credentials: 'include' as const }),
      });
      const text = response.status === 204 ? '' : await response.text();
      return { response, json: parse(text, response) };
    } catch (cause) {
      if (cause instanceof SdkError) throw cause;
      const timedOut = isTimeout(cause);
      const message = timedOut ? 'Request timed out' : cause instanceof Error ? cause.message : 'Network error';
      throw new SdkError(SdkErrorCode.INTERNAL_ERROR, message, 0, undefined, { cause });
    }
  }

  private buildUrl(path: string, query?: Record<string, unknown>): string {
    const url = new URL(/^https?:\/\//.test(path) ? path : `${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  /* Parallel calls share one renewal: a refresh token works once */
  private async renew(): Promise<string | undefined> {
    if (this.#key !== undefined && onWorkers()) return this.obtainToken();
    this.renewal ??= this.obtainToken().finally(() => { this.renewal = null; });
    return this.renewal;
  }

  private async obtainToken(): Promise<string | undefined> {
    if (this._mode === 'cookie') {
      try {
        await inTurn(() => this.request<void>({ method: 'POST', path: '/auth/web/refresh' }));
        this.generation++;
      } catch (error) {
        /* Session gone, not a network trouble: consumers redirect to login */
        if (error instanceof SdkError && error.httpStatus === 401) this.authLostCallbacks.forEach(cb => cb());
        throw error;
      }
    } else if (this.#key !== undefined) {
      const { accessToken, expiresIn } = await this.request<{ accessToken: string; expiresIn: number }>({
        method: 'POST', path: KEY_EXCHANGE, body: { key: this.#key },
      });
      this.replaceToken(accessToken);
      this.renewAt = Date.now() + expiresIn * 1000 - RENEW_BEFORE_EXPIRY_MS;
    } else if (this.onTokenExpired) {
      const { generation, onTokenExpired } = this;
      return this.inTime(Promise.resolve().then(onTokenExpired).then((token) => {
        /* Whoever signed in or out meanwhile knows better */
        if (generation === this.generation) this.replaceToken(token);
        return token;
      }));
    }
    return undefined;
  }

  /* A callback that calls this client with the dead token waits for itself: without a limit every later call would hang */
  private async inTime<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new SdkError(
        SdkErrorCode.INTERNAL_ERROR, 'onTokenExpired did not finish in time', 0, undefined,
        { cause: new DOMException('onTokenExpired did not finish in time', 'TimeoutError') },
      )), this.timeout);
    });
    try {
      return await Promise.race([work, limit]);
    } finally {
      clearTimeout(timer);
    }
  }
}

function parse(text: string, response: Response): unknown {
  if (response.status === 204) return undefined;
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new SdkError(SdkErrorCode.INTERNAL_ERROR, `HTTP ${response.status}: Non-JSON response`, response.status, undefined, { cause });
  }
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

function isEnvelope(json: unknown): json is ApiResult<unknown> & { data?: unknown } {
  return typeof json === 'object' && json !== null && 'status' in json && (json.status === 0 || json.status === 1);
}

/* Links and notes answer errors as { message }; there the HTTP status is all that tells the reason */
function readError(response: Response, json: unknown, hadToken: boolean): SdkError | null {
  if (isEnvelope(json)) return json.status === 0 ? SdkError.fromResponse(json as ApiErrorResponse, response.status) : null;
  if (response.ok) return null;
  const { message } = (json ?? {}) as { message?: unknown };
  return new SdkError(codeOf(response.status, hadToken), typeof message === 'string' ? message : `HTTP ${response.status}`, response.status);
}

function codeOf(status: number, hadToken: boolean): number {
  switch (status) {
    case 401: return hadToken ? SdkErrorCode.INVALID_TOKEN : SdkErrorCode.UNAUTHORIZED;
    case 403: return SdkErrorCode.FORBIDDEN;
    case 404: return SdkErrorCode.NOT_FOUND;
    case 429: return SdkErrorCode.RATE_LIMIT;
    case 503: return SdkErrorCode.SERVICE_UNAVAILABLE;
    default: return status < 500 ? SdkErrorCode.VALIDATION_ERROR : SdkErrorCode.INTERNAL_ERROR;
  }
}
