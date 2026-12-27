import { expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { createSignIn } from '../sign-in';

it('builds the address with a fresh state and an S256 challenge of the verifier it returns', async () => {
  const input = { clientId: 'photo club', redirectUri: 'https://a.example/cb?x=1&y=2' };
  const [first, second] = [await createSignIn(input), await createSignIn(input)];
  const url = new URL(first.url);
  expect(url.origin + url.pathname).toBe('https://fia.li/oauth/authorize');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    response_type: 'code', client_id: 'photo club', redirect_uri: 'https://a.example/cb?x=1&y=2', scope: 'profile', state: first.state,
    code_challenge: createHash('sha256').update(first.codeVerifier).digest('base64url'), code_challenge_method: 'S256',
  });
  for (const value of [first.state, first.codeVerifier]) expect(value).toMatch(/^[\w-]{43}$/);
  expect(new Set([first.state, first.codeVerifier, second.state, second.codeVerifier]).size).toBe(4);
});

it('takes another scope and another site', async () => {
  const url = new URL((await createSignIn({ clientId: 'a', redirectUri: 'https://a.example', scope: 'profile email', siteUrl: 'https://site.test/' })).url);
  expect(url.origin).toBe('https://site.test');
  expect(url.searchParams.get('scope')).toBe('profile email');
});
