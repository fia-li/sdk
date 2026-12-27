import type {
  LoginResponse,
  TwoFactorRequiredResponse,
  RegisterResponse,
  WebAuthResponse,
  WebLoginResponse,
  EmailNotVerifiedResponse,
} from '../types/index.js';

/** Type guard: check if login response requires 2FA */
export function isRequiresTwoFactor(response: LoginResponse): response is TwoFactorRequiredResponse {
  return 'requiresTwoFactor' in response && response.requiresTwoFactor === true;
}

/** Type guard: check if a register/login response indicates the email is not yet verified */
export function isEmailNotVerified(
  response: RegisterResponse | LoginResponse | WebAuthResponse | WebLoginResponse,
): response is EmailNotVerifiedResponse {
  return 'emailNotVerified' in response && response.emailNotVerified === true;
}
