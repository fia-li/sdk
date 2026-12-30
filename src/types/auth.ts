export interface PublicUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  country: string | null;
  language: string;
  createdAt: string;
}

export interface AuthTokens {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

/** Returned by register/login when the account exists but its email is not yet verified */
export interface EmailNotVerifiedResponse {
  emailNotVerified: true;
  email: string;
}

export type RegisterResponse = AuthTokens | EmailNotVerifiedResponse;

export interface TwoFactorRequiredResponse {
  requiresTwoFactor: true;
}

/** Signed in, but the platform asks to switch 2FA on before anything else */
export interface TwoFactorSetupRequiredResponse extends AuthTokens {
  requires2FASetup: true;
}

export type LoginSuccessResponse = AuthTokens;
export type LoginResponse =
  | LoginSuccessResponse
  | TwoFactorRequiredResponse
  | TwoFactorSetupRequiredResponse
  | EmailNotVerifiedResponse;

export interface RefreshTokensResponse {
  accessToken: string;
  refreshToken: string;
}

/* --- Personal keys --- */

export interface PersonalKey {
  id: string;
  name: string;
  /** Last four characters */
  hint: string;
  lastUsedAt: string | null;
  createdAt: string;
}

/* --- Where I am signed in --- */

export interface OpenSession {
  id: string;
  userAgent: string | null;
  /** Two letters, by the address of the network */
  country: string | null;
  city: string | null;
  createdAt: string;
  /** To a quarter of an hour */
  lastUsedAt: string;
  /** The one that asks */
  current: boolean;
}

export interface SignIn {
  id: string;
  userAgent: string | null;
  /** Known only of successful ones, like the city */
  country: string | null;
  city: string | null;
  success: boolean;
  failureReason: 'invalid_credentials' | 'invalid_2fa' | 'email_not_verified' | 'ip_blocked' | (string & {}) | null;
  createdAt: string;
}

/* --- Input types --- */

export interface RegisterInput {
  email: string;
  password: string;
  country?: string;
  language?: string;
  inviteCode?: string;
}

export interface LoginInput {
  email: string;
  password: string;
  twoFactorCode?: string;
}

export interface RefreshInput {
  refreshToken: string;
}

export interface LogoutInput {
  refreshToken: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  token: string;
  password: string;
}

export interface VerifyEmailInput {
  token: string;
}

/* --- 2FA types --- */

export interface TwoFactorSetupResponse {
  secret: string;
  uri: string;
}

export interface TwoFactorVerifyInput {
  /** The password of the account: a session alone is not enough to turn 2FA on. */
  password: string;
  secret: string;
  code: string;
}

export interface TwoFactorVerifyResponse {
  enabled: boolean;
  backupCodes: string[];
}

export interface TwoFactorDisableInput {
  password: string;
  code: string;
}

export interface TwoFactorDisableResponse {
  disabled: boolean;
}

/* --- Web (cookie mode) response types --- */

export interface WebAuthResponse {
  user: PublicUser;
}

export interface WebTwoFactorSetupRequiredResponse {
  user: PublicUser;
  requires2FASetup: true;
}

export type WebLoginResponse =
  | WebAuthResponse
  | TwoFactorRequiredResponse
  | WebTwoFactorSetupRequiredResponse
  | EmailNotVerifiedResponse;
