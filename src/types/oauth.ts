export interface AuthorizeParams {
  client_id: string;
  redirect_uri: string;
  response_type: 'code';
  scope?: string;
  state?: string;
  code_challenge?: string;
  code_challenge_method?: 'S256';
}

export interface AuthorizeInfo {
  /** `checked`: made or reviewed by Fia Li */
  client: { id: string; name: string; checked: boolean };
  scopes: string[];
  redirectUri: string;
  state?: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
}

export interface PostAuthorizeInput {
  client_id: string;
  redirect_uri: string;
  scope?: string;
  state?: string;
  code_challenge?: string;
  code_challenge_method?: 'S256';
  user_id: string;
}

export interface PostAuthorizeResponse {
  redirectUrl: string;
  code: string;
}

export interface TokenInput {
  grant_type: 'authorization_code' | 'refresh_token';
  code?: string;
  redirect_uri?: string;
  client_id: string;
  client_secret: string;
  refresh_token?: string;
  code_verifier?: string;
}

export interface RevokeTokenInput {
  token: string;
  token_type_hint?: 'access_token' | 'refresh_token';
  client_id: string;
  client_secret: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token?: string;
  scope?: string;
}

export interface UserInfoResponse {
  /* Stable for your app, different in every other app */
  sub: string;
  /* Only for apps approved for the email scope */
  email?: string;
  email_verified?: boolean;
  /* Present when OAuth token has service:* scopes */
  services?: Record<string, Record<string, number | boolean | string> | null>;
}

export interface OAuthClientCredentials {
  clientId: string;
  clientSecret: string;
}

/* Self-serve OAuth app (user-owned) — never carries the secret */
export interface UserOAuthApp {
  clientId: string;
  name: string;
  redirectUris: string[];
  scopes: string[];
  /** Belongs to a reviewed service: only its keys can be changed */
  reviewed: boolean;
  createdAt: string;
}

/** A key goes where `client_secret` is expected; an app may have up to five */
export interface OAuthAppKey {
  id: string;
  name: string;
  /** Last four characters */
  hint: string;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface OAuthAppStats {
  /** Signed in now */
  people: number;
  /** Went through sign-in within 30 days */
  signIns30: number;
  /** By UTC day, 30 days, oldest first */
  daily: Array<{ date: string; people: number }>;
}

export interface CreateUserOAuthAppInput {
  name: string;
  redirectUris: string[];
  scopes?: string[];
}

export interface UpdateUserOAuthAppInput {
  name?: string;
  redirectUris?: string[];
  scopes?: string[];
}

/* Connected app — an OAuth client the user has granted active sessions to */
export interface ConnectedApp {
  clientId: string;
  clientName: string;
  scopes: string[];
  grantedAt: string;
  sessionCount: number;
}

export interface ScopedTokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  scope: string;
}
