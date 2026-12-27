import { describe, expect, it } from 'bun:test';
import { isRequiresTwoFactor, isEmailNotVerified } from '../utils';

describe('isRequiresTwoFactor', () => {
  it('should return true for 2FA required response', () => {
    const response = { requiresTwoFactor: true, tempToken: 'abc' } as any;
    expect(isRequiresTwoFactor(response)).toBe(true);
  });

  it('should return false for normal login response', () => {
    const response = { accessToken: 'x', refreshToken: 'y', user: {} } as any;
    expect(isRequiresTwoFactor(response)).toBe(false);
  });
});

describe('isEmailNotVerified', () => {
  it('should return true for an emailNotVerified response', () => {
    const response = { emailNotVerified: true, email: 'a@b.c' } as any;
    expect(isEmailNotVerified(response)).toBe(true);
  });

  it('should return false for a normal auth response', () => {
    const response = { accessToken: 'x', refreshToken: 'y', user: {} } as any;
    expect(isEmailNotVerified(response)).toBe(false);
  });

  it('should return false for a 2FA-required response', () => {
    const response = { requiresTwoFactor: true } as any;
    expect(isEmailNotVerified(response)).toBe(false);
  });
});
