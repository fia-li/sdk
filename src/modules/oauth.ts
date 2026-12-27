import { segment } from '../encoding.js';
import type { HttpClient } from '../http.js';
import type {
  AuthorizeParams,
  AuthorizeInfo,
  PostAuthorizeInput,
  PostAuthorizeResponse,
  TokenInput,
  TokenResponse,
  RevokeTokenInput,
  OAuthAppStats,
  UserInfoResponse,
  OAuthClientCredentials,
  UserOAuthApp,
  CreateUserOAuthAppInput,
  UpdateUserOAuthAppInput,
  OAuthAppKey,
  ConnectedApp,
  ScopedTokenResponse,
  ListResponse,
  MessageResponse,
} from '../types/index.js';

export class OAuthModule {
  constructor(private readonly http: HttpClient) {}

  async getAuthorize(params: AuthorizeParams): Promise<AuthorizeInfo> {
    return this.http.get<AuthorizeInfo>('/auth/oauth/authorize', params as unknown as Record<string, unknown>);
  }

  async authorize(input: PostAuthorizeInput): Promise<PostAuthorizeResponse> {
    return this.http.post<PostAuthorizeResponse>('/auth/oauth/authorize', input);
  }

  async token(input: TokenInput): Promise<TokenResponse> {
    return this.http.post<TokenResponse>('/auth/oauth/token', input);
  }

  /** End what you got from `token`: a refresh token ends the whole sign-in, an access token only itself. Unknown tokens are fine */
  async revoke(input: RevokeTokenInput): Promise<MessageResponse> {
    return this.http.post<MessageResponse>('/auth/oauth/revoke', input);
  }

  /* Raw JSON, not wrapped in ApiResult */
  async getUserInfo(): Promise<UserInfoResponse> {
    return this.http.get<UserInfoResponse>('/auth/oauth/userinfo');
  }

  /* ── Self-serve OAuth apps (user-owned) ── */

  /** List my OAuth applications (secret never returned) */
  async listUserApps(): Promise<ListResponse<UserOAuthApp>> {
    return this.http.get<ListResponse<UserOAuthApp>>('/auth/oauth/apps');
  }

  /** Create an OAuth application — returns the client id + plaintext secret once */
  async createUserApp(input: CreateUserOAuthAppInput): Promise<OAuthClientCredentials> {
    return this.http.post<OAuthClientCredentials>('/auth/oauth/apps', input);
  }

  /** Update an OAuth application */
  async updateUserApp(clientId: string, input: UpdateUserOAuthAppInput): Promise<UserOAuthApp> {
    return this.http.patch<UserOAuthApp>(`/auth/oauth/apps/${segment(clientId)}`, input);
  }

  /** Delete an OAuth application */
  async deleteUserApp(clientId: string): Promise<MessageResponse> {
    return this.http.delete<MessageResponse>(`/auth/oauth/apps/${segment(clientId)}`);
  }

  /** Drop every key of the app and get one new. To replace a key without downtime use createAppKey + revokeAppKey */
  async regenerateUserAppSecret(clientId: string): Promise<OAuthClientCredentials> {
    return this.http.post<OAuthClientCredentials>(`/auth/oauth/apps/${segment(clientId)}/regenerate-secret`);
  }

  /** How many people use my application */
  async getAppStats(clientId: string): Promise<OAuthAppStats> {
    return this.http.get<OAuthAppStats>(`/auth/oauth/apps/${segment(clientId)}/stats`);
  }

  /** Keys of my application, without the keys themselves */
  async listAppKeys(clientId: string): Promise<ListResponse<OAuthAppKey>> {
    return this.http.get<ListResponse<OAuthAppKey>>(`/auth/oauth/apps/${segment(clientId)}/keys`);
  }

  /** Issue one more key — the `key` is returned once and goes where `client_secret` is expected */
  async createAppKey(clientId: string, name: string): Promise<OAuthAppKey & { key: string }> {
    return this.http.post<OAuthAppKey & { key: string }>(`/auth/oauth/apps/${segment(clientId)}/keys`, { name });
  }

  /** Revoke a key: it stops exchanging codes and refreshing sessions at once */
  async revokeAppKey(clientId: string, keyId: string): Promise<MessageResponse> {
    return this.http.delete<MessageResponse>(`/auth/oauth/apps/${segment(clientId)}/keys/${segment(keyId)}`);
  }

  /* ── Connected apps ── */

  /** List apps the user has connected (granted active sessions to) */
  async listConnectedApps(): Promise<ListResponse<ConnectedApp>> {
    return this.http.get<ListResponse<ConnectedApp>>('/auth/oauth/connected-apps');
  }

  /** Revoke a connected app — kills all the user's sessions for that client */
  async revokeConnectedApp(clientId: string): Promise<{ revoked: number }> {
    return this.http.delete<{ revoked: number }>(`/auth/oauth/connected-apps/${segment(clientId)}`);
  }

  /* ── Scoped token (embedded tabs) ── */

  /** Mint a short-lived scoped access token for an embedded service tab */
  async getScopedToken(serviceSlug: string): Promise<ScopedTokenResponse> {
    return this.http.post<ScopedTokenResponse>(`/auth/oauth/token/scoped/${segment(serviceSlug)}`);
  }
}
