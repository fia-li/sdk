import { SdkError, SdkErrorCode } from './errors.js';
import { HttpClient, type AuthMode, type HttpMethod, type RequestOptions } from './http.js';
import { AuthModule } from './modules/auth.js';
import { MailModule } from './modules/mail.js';
import { BillingModule } from './modules/billing.js';
import { UserModule } from './modules/user.js';
import { OAuthModule } from './modules/oauth.js';
import { ServicesModule } from './modules/services.js';
import { LinksModule } from './modules/links.js';
import { NotesModule } from './modules/notes.js';
import { PayModule } from './modules/pay.js';
import type { AnnouncementConfig, LandingStats } from './types/index.js';

export interface FiaLiClientOptions {
  /** API base URL (default: https://api.fia.li) */
  baseUrl?: string;
  /** Address of the site, where links and notes live (default: https://fia.li; with your own baseUrl there is no default) */
  siteUrl?: string;
  /** JWT access token (bearer mode only) */
  token?: string;
  /** Personal key from the dashboard (`flp_…`), for scripts. The client gets and renews access tokens with it by itself */
  key?: string;
  /** Request timeout in ms (default: 15000) */
  timeout?: number;
  /** The language you show to people, like `ru`: letters about what they do come in it (English and Russian for now) */
  language?: string;
  /** Auth mode: 'bearer' (default) for server/mobile, 'cookie' for SPA */
  mode?: AuthMode;
  /**
   * Called on 401 — return new access token to auto-retry (bearer mode only). Parallel calls share one refresh.
   * It has `timeout` to finish. On this same client call only `auth.refresh` or `auth.login` in it
   */
  onTokenExpired?: () => Promise<string>;
}

/* The API answers at both: api.fia.li and fia.li/api */
const FIA_LI = /^https:\/\/(api\.)?fia\.li(\/|$)/;

export class FiaLiClient {
  private readonly http: HttpClient;

  /** Authentication: register, login, refresh, logout, 2FA, password reset, email verify */
  readonly auth: AuthModule;
  /** Email masks: mailboxes CRUD, filters CRUD */
  readonly mail: MailModule;
  /** Plans & subscriptions */
  readonly billing: BillingModule;
  /** Current user profile & dashboard */
  readonly user: UserModule;
  /** OAuth 2.0 + PKCE: authorize, token, userinfo */
  readonly oauth: OAuthModule;
  /** Service registry: list/get active services */
  readonly services: ServicesModule;
  /** Short links: r.fia.li */
  readonly links: LinksModule;
  /** Notes that burn after reading */
  readonly notes: NotesModule;
  /** Shops that take crypto, and the page of payment */
  readonly pay: PayModule;

  constructor(options: FiaLiClientOptions = {}) {
    if (options.key !== undefined && (options.token !== undefined || options.onTokenExpired || options.mode === 'cookie')) {
      throw new TypeError('A client with a personal key gets its tokens by itself: drop token, onTokenExpired and cookie mode');
    }
    const siteUrl = options.siteUrl ?? (options.baseUrl === undefined || FIA_LI.test(options.baseUrl) ? 'https://fia.li' : undefined);
    this.http = new HttpClient({
      baseUrl: options.baseUrl ?? 'https://api.fia.li',
      ...(siteUrl !== undefined && { siteUrl }),
      mode: options.mode ?? 'bearer',
      ...(options.token !== undefined && { token: options.token }),
      ...(options.key !== undefined && { key: options.key }),
      ...(options.timeout !== undefined && { timeout: options.timeout }),
      ...(options.language !== undefined && { language: options.language }),
      ...(options.onTokenExpired !== undefined && { onTokenExpired: options.onTokenExpired }),
    });

    this.auth = new AuthModule(this.http);
    this.mail = new MailModule(this.http);
    this.billing = new BillingModule(this.http);
    this.user = new UserModule(this.http);
    this.oauth = new OAuthModule(this.http);
    this.services = new ServicesModule(this.http);
    this.links = new LinksModule(this.http);
    this.notes = new NotesModule(this.http);
    this.pay = new PayModule(this.http);
  }

  /** Current auth mode */
  get authMode(): AuthMode {
    return this.http.authMode;
  }

  /** Register global callback for SERVICE_UNAVAILABLE (503) — maintenance detection. Returns an unsubscribe fn. */
  onServiceUnavailable(cb: () => void): () => void {
    return this.http.setOnServiceUnavailable(cb);
  }

  /** Register callback for auth loss — fires when token refresh fails (cookie mode). Returns an unsubscribe fn. */
  onAuthLost(cb: () => void): () => void {
    return this.http.setOnAuthLost(cb);
  }

  /** Set JWT access token for all subsequent requests (bearer mode only; a client with a personal key gets its own) */
  setToken(token: string | undefined): void {
    this.http.setToken(token);
  }

  /** Get current JWT access token */
  getToken(): string | undefined {
    return this.http.getToken();
  }

  /**
   * Call a path of the API that has no method here yet: `client.request<Thing>('GET', '/things', { query: { page: 2 } })`.
   * Sign-in, renewal and errors are the same as everywhere
   */
  async request<T = unknown>(method: HttpMethod, path: string, options: RequestOptions = {}): Promise<T> {
    /* Glued to the address of the API, anything else could name another host, and the token would go there */
    if (!path.startsWith('/')) throw new SdkError(SdkErrorCode.VALIDATION_ERROR, 'A path starts with /, for example /me');
    return this.http.request<T>({ method, path, query: options.query, body: options.body, timeout: options.timeout });
  }

  /** Announcement of fia.li to its people (no auth required) */
  async getAnnouncement(): Promise<AnnouncementConfig> {
    return this.http.get<AnnouncementConfig>('/public/announcement');
  }

  /** Totals of all masks of fia.li (no auth required) */
  async getLandingStats(): Promise<LandingStats> {
    return this.http.get<LandingStats>('/public/landing-stats');
  }
}
