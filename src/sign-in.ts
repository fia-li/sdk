/* The first half of the authorization code flow: the address to send a person to, and what to remember until they come back */
import { toBase64Url } from './encoding.js';

export interface CreateSignInOptions {
  clientId: string;
  /** Exactly as registered for the app */
  redirectUri: string;
  /** Space separated (default: `profile`) */
  scope?: string;
  /** Default: https://fia.li */
  siteUrl?: string;
}

export interface SignIn {
  /** Redirect the person here */
  url: string;
  /** Must come back unchanged in the `state` parameter */
  state: string;
  /** Goes into the token request as `code_verifier` */
  codeVerifier: string;
}

/**
 * Start a sign-in with state and PKCE. Keep `state` and `codeVerifier` on your side, tied to this browser (a session or an
 * HttpOnly cookie), and compare the state before you exchange the code.
 */
export async function createSignIn(options: CreateSignInOptions): Promise<SignIn> {
  const state = randomText();
  const codeVerifier = randomText();
  const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));

  const url = new URL(`${(options.siteUrl ?? 'https://fia.li').replace(/\/$/, '')}/oauth/authorize`);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    scope: options.scope ?? 'profile',
    state,
    code_challenge: toBase64Url(new Uint8Array(challenge)),
    code_challenge_method: 'S256',
  }).toString();
  return { url: url.toString(), state, codeVerifier };
}

function randomText(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}
