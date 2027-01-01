/* Client */
export { FiaLiClient } from './client.js';
export type { FiaLiClientOptions } from './client.js';

/* HTTP */
export type { AuthMode, HttpMethod, RequestOptions } from './http.js';

/* Sign-in with Fia Li (server side) */
export { createLogin } from './login.js';
export type { Login, LoginOptions, LoginResult, LoginUser } from './login.js';
export { createSignIn } from './sign-in.js';
export type { CreateSignInOptions, SignIn } from './sign-in.js';

/* Payments of a shop (server side) */
export { createPayments } from './payments.js';
export type { Payments, PaymentsOptions, WebhookHeaders } from './payments.js';

/* Token verification (server side) */
export { verifyToken } from './verify-token.js';
export type { VerifyTokenOptions, VerifiedToken } from './verify-token.js';

/* Errors */
export { SdkError, SdkErrorCode } from './errors.js';
export type { SdkErrorCodeValue } from './errors.js';

/* Types — re-export the full public type surface (single source of truth: ./types) */
export type * from './types/index.js';

/* Modules */
export { AuthModule, TwoFactorModule, PersonalKeysModule, SessionsModule } from './modules/auth.js';
export { MailModule } from './modules/mail.js';
export { BillingModule } from './modules/billing.js';
export { UserModule } from './modules/user.js';
export { OAuthModule } from './modules/oauth.js';
export { ServicesModule } from './modules/services.js';
export { LinksModule } from './modules/links.js';
export { NotesModule } from './modules/notes.js';
export { PayModule } from './modules/pay.js';

/* Utils */
export { isRequiresTwoFactor, isEmailNotVerified } from './utils/index.js';
