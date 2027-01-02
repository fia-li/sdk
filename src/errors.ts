export const SdkErrorCode = {
  /* System */
  UNAUTHORIZED: 1001,
  FORBIDDEN: 1002,
  NOT_FOUND: 1003,
  VALIDATION_ERROR: 1004,
  RATE_LIMIT: 1005,
  INTERNAL_ERROR: 1006,
  SERVICE_UNAVAILABLE: 1007,
  ACCOUNT_LOCKED: 1008,
  ACCOUNT_FROZEN: 1009,

  /* Auth */
  USER_EXISTS: 2001,
  USER_NOT_FOUND: 2002,
  INVALID_CREDENTIALS: 2003,
  EMAIL_NOT_VERIFIED: 2004,
  INVALID_TOKEN: 2005,
  TOKEN_EXPIRED: 2006,
  SESSION_NOT_FOUND: 2007,
  INVALID_2FA_CODE: 2008,
  INVALID_VERIFICATION_TOKEN: 2009,
  INVALID_EMAIL: 2010,
  PERSONAL_KEY_NOT_FOUND: 2011,
  PERSONAL_KEY_LIMIT: 2012,

  /* Mail */
  MAILBOX_EXISTS: 3001,
  MAILBOX_NOT_FOUND: 3002,
  MAILBOX_LIMIT: 3003,
  FILTER_LIMIT: 3004,
  MASK_ALREADY_EXISTS: 3005,
  FILTER_NOT_FOUND: 3006,
  INVALID_REGEX: 3007,
  DOMAIN_TOGGLE_NOT_FOUND: 3008,
  DOMAIN_TOGGLE_EXISTS: 3009,
  MASK_RESERVED: 3010,
  FORWARD_ADDRESS_NOT_FOUND: 3011,
  FORWARD_ADDRESS_NOT_VERIFIED: 3012,
  FORWARD_ADDRESS_EXISTS: 3013,
  FORWARD_ADDRESS_LIMIT: 3014,
  FORWARD_ADDRESS_IN_USE: 3015,

  /* Billing */
  PLAN_NOT_FOUND: 4001,
  SUBSCRIPTION_EXISTS: 4002,
  SUBSCRIPTION_NOT_FOUND: 4003,
  PAYMENT_FAILED: 4004,
  PAYMENT_PROVIDER_UNAVAILABLE: 4005,

  /* OAuth */
  OAUTH_INVALID_CLIENT: 5001,
  OAUTH_INVALID_REDIRECT: 5002,
  OAUTH_INVALID_SCOPE: 5003,
  OAUTH_INVALID_CODE: 5004,
  OAUTH_CODE_EXPIRED: 5005,
  OAUTH_CLIENT_EXISTS: 5006,
  OAUTH_LIMIT_EXCEEDED: 5007,
  OAUTH_KEY_NOT_FOUND: 5008,
  OAUTH_KEY_LIMIT: 5009,
  OAUTH_UNSUPPORTED_GRANT: 5010,

  /* Config */
  INVALID_CONFIG_VALUE: 6001,
  REGISTRATION_DISABLED: 6002,
  INVALID_INVITE_CODE: 6003,
  OAUTH_DISABLED: 6004,
  REQUIRE_2FA_SETUP: 6005,
  OWN_DOMAIN_REGISTRATION_BLOCKED: 6006,

  /* Registry */
  SERVICE_NOT_FOUND: 7001,
  SERVICE_SLUG_EXISTS: 7002,
  SERVICE_SYNC_FAILED: 7003,
  INVALID_SERVICE_CAPABILITIES: 7004,
  SERVICE_NOT_ACTIVE: 7005,
  SUBMISSION_NOT_FOUND: 7006,
  SUBMISSION_CHECKS_FAILED: 7007,
  SUBMISSION_CHANGED: 7008,
  SUBMISSION_CLOSED: 7009,
  SUBMISSION_LIMIT: 7010,

  /* Payments of shops */
  PAY_SHOP_NOT_FOUND: 8001,
  PAY_INVOICE_NOT_FOUND: 8002,
  PAY_ORDER_TAKEN: 8003,
  PAY_SHOPS_CLOSED: 8004,
  PAY_SHOP_LIMIT: 8005,
  PAY_SHOP_OFF: 8006,
  PAY_INVOICE_CLOSED: 8007,
  PAY_NO_PRICE: 8008,
  PAY_SHOP_BUSY: 8009,
  PAY_ADDRESS_NOT_FOUND: 8010,
} as const;

export type SdkErrorCodeValue = (typeof SdkErrorCode)[keyof typeof SdkErrorCode];

export interface ValidationErrorDetails {
  on: string;
  fields?: Record<string, string>;
}

export class SdkError extends Error {
  readonly name = 'SdkError';

  constructor(
    public readonly code: number,
    message: string,
    public readonly httpStatus: number = 0,
    public readonly details?: ValidationErrorDetails | string | Record<string, unknown>,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }

  static fromResponse(
    response: { error: { code: number; message: string; details?: ValidationErrorDetails | string | Record<string, unknown> } },
    httpStatus = 0,
  ): SdkError {
    return new SdkError(response.error.code, response.error.message, httpStatus, response.error.details);
  }

  /** The answer did not come in time. The server may still have done the work */
  get isTimeout(): boolean {
    return this.httpStatus === 0 && this.cause instanceof Error && /^(Timeout|Abort)Error$/.test(this.cause.name);
  }

  /** No answer at all: DNS, connection, CORS. The reason is in `cause` */
  get isNetworkError(): boolean {
    return this.code === SdkErrorCode.INTERNAL_ERROR && this.httpStatus === 0 && !this.isTimeout;
  }

  get isUnauthorized(): boolean {
    return this.code === SdkErrorCode.UNAUTHORIZED || this.code === SdkErrorCode.INVALID_TOKEN;
  }

  get isForbidden(): boolean {
    return this.code === SdkErrorCode.FORBIDDEN;
  }

  get isNotFound(): boolean {
    return this.code === SdkErrorCode.NOT_FOUND;
  }

  get isValidation(): boolean {
    return this.code === SdkErrorCode.VALIDATION_ERROR;
  }

  get isRateLimit(): boolean {
    return this.code === SdkErrorCode.RATE_LIMIT;
  }

  get isAccountLocked(): boolean {
    return this.code === SdkErrorCode.ACCOUNT_LOCKED;
  }

  get isAccountFrozen(): boolean {
    return this.code === SdkErrorCode.ACCOUNT_FROZEN;
  }

  get isServiceUnavailable(): boolean {
    return this.code === SdkErrorCode.SERVICE_UNAVAILABLE;
  }

  get isRegistrationDisabled(): boolean {
    return this.code === SdkErrorCode.REGISTRATION_DISABLED;
  }

  get isInvalidInviteCode(): boolean {
    return this.code === SdkErrorCode.INVALID_INVITE_CODE;
  }

  get isOAuthDisabled(): boolean {
    return this.code === SdkErrorCode.OAUTH_DISABLED;
  }

  get isRequires2FASetup(): boolean {
    return this.code === SdkErrorCode.REQUIRE_2FA_SETUP;
  }

  get isOwnDomainBlocked(): boolean {
    return this.code === SdkErrorCode.OWN_DOMAIN_REGISTRATION_BLOCKED;
  }

  get isServiceNotFound(): boolean {
    return this.code === SdkErrorCode.SERVICE_NOT_FOUND;
  }

  /* Typed validation details — available when isValidation is true */
  get validationDetails(): ValidationErrorDetails | null {
    if (!this.isValidation || !this.details || typeof this.details !== 'object') return null;
    return this.details as ValidationErrorDetails;
  }

  /* Shortcut: field name → error message map */
  getFieldErrors(): Record<string, string> {
    return this.validationDetails?.fields ?? {};
  }
}
