import { describe, expect, it } from 'bun:test';
import { SdkError, SdkErrorCode } from '../errors';

describe('SdkError', () => {
  describe('construction', () => {
    it('should set code, message, httpStatus and details', () => {
      const err = new SdkError(1001, 'Unauthorized', 401, { on: 'body' });

      expect(err.code).toBe(1001);
      expect(err.message).toBe('Unauthorized');
      expect(err.httpStatus).toBe(401);
      expect(err.details).toEqual({ on: 'body' });
      expect(err.name).toBe('SdkError');
      expect(err).toBeInstanceOf(Error);
    });

    it('should default httpStatus to 0', () => {
      const err = new SdkError(1006, 'Network error');
      expect(err.httpStatus).toBe(0);
      expect(err.details).toBeUndefined();
    });
  });

  describe('fromResponse', () => {
    it('should create SdkError from API error response', () => {
      const err = SdkError.fromResponse(
        { error: { code: 2001, message: 'User already exists', details: { on: 'body', fields: { email: 'taken' } } } },
        409,
      );

      expect(err).toBeInstanceOf(SdkError);
      expect(err.code).toBe(2001);
      expect(err.message).toBe('User already exists');
      expect(err.httpStatus).toBe(409);
      expect(err.details).toEqual({ on: 'body', fields: { email: 'taken' } });
    });

    it('should default httpStatus to 0 when not provided', () => {
      const err = SdkError.fromResponse({ error: { code: 1006, message: 'fail' } });
      expect(err.httpStatus).toBe(0);
    });
  });

  describe('getter properties', () => {
    it('isUnauthorized — UNAUTHORIZED code', () => {
      expect(new SdkError(SdkErrorCode.UNAUTHORIZED, 'x').isUnauthorized).toBe(true);
    });

    it('isUnauthorized — INVALID_TOKEN code', () => {
      expect(new SdkError(SdkErrorCode.INVALID_TOKEN, 'x').isUnauthorized).toBe(true);
    });

    it('isUnauthorized — false for other codes', () => {
      expect(new SdkError(SdkErrorCode.FORBIDDEN, 'x').isUnauthorized).toBe(false);
    });

    it('isForbidden', () => {
      expect(new SdkError(SdkErrorCode.FORBIDDEN, 'x').isForbidden).toBe(true);
      expect(new SdkError(SdkErrorCode.NOT_FOUND, 'x').isForbidden).toBe(false);
    });

    it('isNotFound', () => {
      expect(new SdkError(SdkErrorCode.NOT_FOUND, 'x').isNotFound).toBe(true);
    });

    it('isValidation', () => {
      expect(new SdkError(SdkErrorCode.VALIDATION_ERROR, 'x').isValidation).toBe(true);
    });

    it('isRateLimit', () => {
      expect(new SdkError(SdkErrorCode.RATE_LIMIT, 'x').isRateLimit).toBe(true);
    });

    it('isAccountFrozen', () => {
      expect(new SdkError(SdkErrorCode.ACCOUNT_FROZEN, 'x').isAccountFrozen).toBe(true);
    });
    it('isAccountLocked', () => {
      expect(new SdkError(SdkErrorCode.ACCOUNT_LOCKED, 'x').isAccountLocked).toBe(true);
    });

    it('isServiceUnavailable', () => {
      expect(new SdkError(SdkErrorCode.SERVICE_UNAVAILABLE, 'x').isServiceUnavailable).toBe(true);
    });

    it('isRegistrationDisabled', () => {
      expect(new SdkError(SdkErrorCode.REGISTRATION_DISABLED, 'x').isRegistrationDisabled).toBe(true);
    });

    it('isInvalidInviteCode', () => {
      expect(new SdkError(SdkErrorCode.INVALID_INVITE_CODE, 'x').isInvalidInviteCode).toBe(true);
    });

    it('isOAuthDisabled', () => {
      expect(new SdkError(SdkErrorCode.OAUTH_DISABLED, 'x').isOAuthDisabled).toBe(true);
    });

    it('isRequires2FASetup', () => {
      expect(new SdkError(SdkErrorCode.REQUIRE_2FA_SETUP, 'x').isRequires2FASetup).toBe(true);
    });

    it('isOwnDomainBlocked', () => {
      expect(new SdkError(SdkErrorCode.OWN_DOMAIN_REGISTRATION_BLOCKED, 'x').isOwnDomainBlocked).toBe(true);
    });

    it('isServiceNotFound', () => {
      expect(new SdkError(SdkErrorCode.SERVICE_NOT_FOUND, 'x').isServiceNotFound).toBe(true);
    });
  });

  describe('validationDetails', () => {
    it('should return details when isValidation and details is object', () => {
      const details = { on: 'body', fields: { email: 'Invalid email' } };
      const err = new SdkError(SdkErrorCode.VALIDATION_ERROR, 'Validation failed', 400, details);

      expect(err.validationDetails).toEqual(details);
    });

    it('should return null when not a validation error', () => {
      const err = new SdkError(SdkErrorCode.NOT_FOUND, 'nope', 404, { on: 'body' });
      expect(err.validationDetails).toBeNull();
    });

    it('should return null when details is undefined', () => {
      const err = new SdkError(SdkErrorCode.VALIDATION_ERROR, 'fail', 400);
      expect(err.validationDetails).toBeNull();
    });

    it('should return null when details is a string', () => {
      const err = new SdkError(SdkErrorCode.VALIDATION_ERROR, 'fail', 400, 'some string');
      expect(err.validationDetails).toBeNull();
    });
  });

  describe('getFieldErrors', () => {
    it('should return fields map from validation details', () => {
      const err = new SdkError(
        SdkErrorCode.VALIDATION_ERROR,
        'fail',
        400,
        { on: 'body', fields: { email: 'required', password: 'too short' } },
      );

      expect(err.getFieldErrors()).toEqual({ email: 'required', password: 'too short' });
    });

    it('should return empty object when no fields', () => {
      const err = new SdkError(SdkErrorCode.VALIDATION_ERROR, 'fail', 400, { on: 'body' });
      expect(err.getFieldErrors()).toEqual({});
    });

    it('should return empty object when not a validation error', () => {
      const err = new SdkError(SdkErrorCode.NOT_FOUND, 'nope', 404);
      expect(err.getFieldErrors()).toEqual({});
    });
  });

  describe('SdkErrorCode constants', () => {
    it('should have correct system codes', () => {
      expect(SdkErrorCode.UNAUTHORIZED).toBe(1001);
      expect(SdkErrorCode.FORBIDDEN).toBe(1002);
      expect(SdkErrorCode.NOT_FOUND).toBe(1003);
      expect(SdkErrorCode.VALIDATION_ERROR).toBe(1004);
      expect(SdkErrorCode.RATE_LIMIT).toBe(1005);
      expect(SdkErrorCode.INTERNAL_ERROR).toBe(1006);
      expect(SdkErrorCode.SERVICE_UNAVAILABLE).toBe(1007);
    });

    it('should have correct auth codes', () => {
      expect(SdkErrorCode.USER_EXISTS).toBe(2001);
      expect(SdkErrorCode.INVALID_TOKEN).toBe(2005);
      expect(SdkErrorCode.TOKEN_EXPIRED).toBe(2006);
    });

    it('should have correct mail codes', () => {
      expect(SdkErrorCode.MAILBOX_EXISTS).toBe(3001);
      expect(SdkErrorCode.MAILBOX_NOT_FOUND).toBe(3002);
    });

    it('should have correct billing codes', () => {
      expect(SdkErrorCode.PLAN_NOT_FOUND).toBe(4001);
      expect(SdkErrorCode.SUBSCRIPTION_NOT_FOUND).toBe(4003);
    });

    it('should have correct registry codes', () => {
      expect(SdkErrorCode.SERVICE_NOT_FOUND).toBe(7001);
      expect(SdkErrorCode.SERVICE_SLUG_EXISTS).toBe(7002);
    });
  });
});
