import { segment } from '../encoding.js';
import { SdkError, SdkErrorCode } from '../errors.js';
import type { HttpClient } from '../http.js';
import { inTurn } from '../tabs.js';
import type {
  RegisterInput,
  LoginInput,
  RefreshInput,
  LogoutInput,
  ForgotPasswordInput,
  ResetPasswordInput,
  VerifyEmailInput,
  LoginResponse,
  RegisterResponse,
  RefreshTokensResponse,
  TwoFactorSetupResponse,
  TwoFactorVerifyInput,
  TwoFactorVerifyResponse,
  TwoFactorDisableInput,
  TwoFactorDisableResponse,
  MessageResponse,
  WebAuthResponse,
  WebLoginResponse,
  EmailNotVerifiedResponse,
  ListResponse,
  PersonalKey,
  PageQuery,
  PaginatedResponse,
  OpenSession,
  SignIn,
} from '../types/index.js';

export class TwoFactorModule {
  constructor(private readonly http: HttpClient) {}

  async setup(): Promise<TwoFactorSetupResponse> {
    return this.http.get<TwoFactorSetupResponse>('/auth/2fa/setup');
  }

  async verify(input: TwoFactorVerifyInput): Promise<TwoFactorVerifyResponse> {
    return this.http.post<TwoFactorVerifyResponse>('/auth/2fa/verify', input);
  }

  async disable(input: TwoFactorDisableInput): Promise<TwoFactorDisableResponse> {
    return this.http.post<TwoFactorDisableResponse>('/auth/2fa/disable', input);
  }
}

/** Keys for my own scripts. Managed only with a normal sign-in, not with a key */
export class PersonalKeysModule {
  constructor(private readonly http: HttpClient) {}

  async list(): Promise<ListResponse<PersonalKey>> {
    return this.http.get<ListResponse<PersonalKey>>('/auth/keys');
  }

  /** The `key` is returned once. Ten keys at most */
  async create(name: string): Promise<PersonalKey & { key: string }> {
    return this.http.post<PersonalKey & { key: string }>('/auth/keys', { name });
  }

  /** The key and the access tokens made with it stop working at once */
  async revoke(id: string): Promise<MessageResponse> {
    return this.http.delete<MessageResponse>(`/auth/keys/${segment(id)}`);
  }
}

/** Where I am signed in to Fia Li. Like the keys, only with a normal sign-in */
export class SessionsModule {
  constructor(private readonly http: HttpClient) {}

  /** The one that asks is first. Apps are not here: see `oauth.listConnectedApps()` */
  async list(): Promise<ListResponse<OpenSession>> {
    return this.http.get<ListResponse<OpenSession>>('/auth/sessions');
  }

  /** That browser is signed out at once */
  async end(id: string): Promise<MessageResponse> {
    return this.http.delete<MessageResponse>(`/auth/sessions/${segment(id)}`);
  }

  /** Sign-ins and failed tries of the last 90 days, the newest first */
  async history(query?: PageQuery): Promise<PaginatedResponse<SignIn>> {
    return this.http.get<PaginatedResponse<SignIn>>('/auth/sign-ins', query as Record<string, unknown>);
  }
}

export class AuthModule {
  readonly twoFactor: TwoFactorModule;
  readonly keys: PersonalKeysModule;
  readonly sessions: SessionsModule;

  constructor(private readonly http: HttpClient) {
    this.twoFactor = new TwoFactorModule(http);
    this.keys = new PersonalKeysModule(http);
    this.sessions = new SessionsModule(http);
  }

  async register(input: RegisterInput): Promise<RegisterResponse | WebAuthResponse> {
    if (this.http.authMode === 'cookie') {
      return this.switchPerson(this.http.post<WebAuthResponse | EmailNotVerifiedResponse>('/auth/web/register', input));
    }

    const result = await this.http.post<RegisterResponse>('/auth/register', input);
    /* emailNotVerified responses carry no tokens — only persist when present */
    if ('accessToken' in result) {
      this.http.setToken(result.accessToken);
    }
    return result;
  }

  async login(input: LoginInput): Promise<LoginResponse | WebLoginResponse> {
    if (this.http.authMode === 'cookie') {
      return this.switchPerson(this.http.post<WebLoginResponse>('/auth/web/login', input));
    }

    const result = await this.http.post<LoginResponse>('/auth/login', input);
    if ('accessToken' in result) {
      this.http.setToken(result.accessToken);
    }
    return result;
  }

  async refresh(input?: RefreshInput): Promise<RefreshTokensResponse | MessageResponse> {
    if (this.http.authMode === 'cookie') {
      /* Cookie mode: no body needed, server reads refresh_token cookie */
      let answer: MessageResponse = { message: 'Tokens refreshed' };
      await inTurn(async () => { answer = await this.http.post<MessageResponse>('/auth/web/refresh'); });
      return answer;
    }

    const keep = this.http.refreshedToken();
    const result = await this.http.post<RefreshTokensResponse>('/auth/refresh', withRefreshToken(input, 'refresh'));
    keep(result.accessToken);
    return result;
  }

  async logout(input?: LogoutInput): Promise<MessageResponse> {
    if (this.http.authMode === 'cookie') {
      return this.switchPerson(this.http.post<MessageResponse>('/auth/web/logout'));
    }

    const result = await this.http.post<MessageResponse>('/auth/logout', withRefreshToken(input, 'logout'));
    this.http.setToken(undefined);
    return result;
  }

  /* Cookies change out of our sight. This tells the client not to repeat earlier requests for whoever comes next */
  private async switchPerson<T>(answer: Promise<T>): Promise<T> {
    const result = await answer;
    this.http.setToken(undefined);
    return result;
  }

  async forgotPassword(input: ForgotPasswordInput): Promise<MessageResponse> {
    return this.http.post<MessageResponse>('/auth/password/forgot', input);
  }

  async resetPassword(input: ResetPasswordInput): Promise<MessageResponse> {
    return this.http.post<MessageResponse>('/auth/password/reset', input);
  }

  async sendVerification(): Promise<MessageResponse> {
    return this.http.post<MessageResponse>('/auth/verify/send');
  }

  async confirmVerification(input: VerifyEmailInput): Promise<MessageResponse> {
    return this.http.post<MessageResponse>('/auth/verify/confirm', input);
  }

  async confirmVerificationCode(input: { code: string }): Promise<MessageResponse> {
    return this.http.post<MessageResponse>('/auth/verify/confirm-code', input);
  }
}

function withRefreshToken<T extends { refreshToken: string }>(input: T | undefined, method: string): T {
  if (!input?.refreshToken) {
    throw new SdkError(SdkErrorCode.VALIDATION_ERROR, `auth.${method}() needs { refreshToken } in bearer mode: the client does not keep it`);
  }
  return input;
}
