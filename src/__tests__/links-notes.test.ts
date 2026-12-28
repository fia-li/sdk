import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { FiaLiClient } from '../client';
import { SdkErrorCode } from '../errors';

const originalFetch = globalThis.fetch;
interface Seen { method: string; url: string; body: any; auth: string | undefined }
let seen: Seen[];
let answer: (request: Seen) => Response;
const fia = new FiaLiClient({ token: 'jwt' });

beforeEach(() => {
  seen = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const request = {
      method: init.method!, url, body: init.body ? JSON.parse(init.body as string) : undefined,
      auth: (init.headers as Record<string, string>)['Authorization'],
    };
    seen.push(request);
    return answer(request);
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = originalFetch; });

describe('links', () => {
  it('go to the site, with the token, and come without the envelope', async () => {
    answer = ({ method }) => (method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id: 'a/b', slug: 's' }));
    await fia.links.list({ page: 2, limit: 50 });
    await fia.links.create({ targetUrl: 'https://a.example' });
    await fia.links.get('a/b');
    await fia.links.update('a/b', { title: null, enabled: false });
    await fia.links.analytics('a/b');
    expect(await fia.links.delete('a/b')).toBeUndefined();
    expect(seen.map((r) => `${r.method} ${r.url}`)).toEqual([
      'GET https://fia.li/api/redirects?page=2&limit=50',
      'POST https://fia.li/api/redirects',
      'GET https://fia.li/api/redirects/a%2Fb',
      'PATCH https://fia.li/api/redirects/a%2Fb',
      'GET https://fia.li/api/redirects/a%2Fb/analytics',
      'DELETE https://fia.li/api/redirects/a%2Fb',
    ]);
    expect(seen[3]!.body).toEqual({ title: null, enabled: false });
    expect(new Set(seen.map((r) => r.auth))).toEqual(new Set(['Bearer jwt']));
  });

  it('tell how much of the plan is used', async () => {
    const usage = { links: { used: 3, limit: 50 }, clicks: { used: 120, limit: -1, resetsAt: '2027-01-01T00:00:00.000Z' } };
    answer = () => Response.json(usage);
    expect(await fia.links.getUsage()).toEqual(usage);
    expect(seen).toMatchObject([{ method: 'GET', url: 'https://fia.li/api/redirects/usage', auth: 'Bearer jwt' }]);
  });

  it('errors keep the message and get a code by the status', async () => {
    const cases = [[401, 2005], [403, 1002], [404, 1003], [409, 1004], [422, 1004], [429, 1005], [503, 1007], [500, 1006]] as const;
    for (const [status, code] of cases) {
      answer = () => Response.json({ message: `m${status}` }, { status });
      await expect(fia.links.get('x')).rejects.toMatchObject({ code, httpStatus: status, message: `m${status}` });
    }
    await expect(new FiaLiClient({ siteUrl: 'https://site.test/' }).links.get('x')).rejects.toMatchObject({ httpStatus: 500 });
    expect(seen.at(-1)).toMatchObject({ url: 'https://site.test/api/redirects/x', auth: undefined });
  });
});

/* The same format written by hand: notes made elsewhere must open too */
const b64 = (u: Uint8Array) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); };
const un = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function siteLock(text: string) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']), iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text))), all = new Uint8Array(12 + body.length); all.set(iv); all.set(body, 12);
  return { ciphertext: b64(all), key: b64(new Uint8Array(await crypto.subtle.exportKey('raw', key))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') };
}
async function siteUnlock(ciphertext: string, key: string) {
  const all = un(ciphertext), k = await crypto.subtle.importKey('raw', un(key.replace(/-/g, '+').replace(/_/g, '/')), 'AES-GCM', false, ['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, k, all.subarray(12)));
}

describe('notes', () => {
  const id = 'a1'.repeat(16);
  const text = 'Ключ под горшком 🔑\n';

  it('the site reads what the SDK writes', async () => {
    answer = () => Response.json({ id, ttlHours: 24, expiresAt: '2027-01-01T00:00:00.000Z' });
    for (let i = 0; i < 20; i++) {
      const note = await fia.notes.create(text, { ttlHours: 168 });
      const [address, key] = note.link.split('#') as [string, string];
      expect(address).toBe(`https://fia.li/s/${id}`);
      expect(key).toMatch(/^[\w-]{43}$/);
      expect(note.ttlHours).toBe(24);

      const { method, url, body } = seen.at(-1)!;
      expect({ method, url, ttl: body.ttlHours }).toEqual({ method: 'POST', url: 'https://fia.li/api/tainik/notes', ttl: 168 });
      expect(JSON.stringify(body)).not.toContain(key);
      expect(await siteUnlock(body.ciphertext, key)).toBe(text);
    }
    expect(new Set(seen.map((r) => r.body.ciphertext.slice(0, 16))).size).toBe(20);
  });

  it('the SDK reads what the site writes, and never sends the key', async () => {
    const { ciphertext, key } = await siteLock(text);
    answer = () => Response.json({ ciphertext });
    expect(await fia.notes.open(`https://fia.li/s/${id}#${key}`)).toBe(text);
    expect(seen).toMatchObject([{ method: 'POST', url: `https://fia.li/api/tainik/notes/${id}/reveal`, body: undefined }]);
  });

  it('tell how many are made today', async () => {
    const usage = { notes: { used: 2, limit: 10, resetsAt: '2026-12-29T00:00:00.000Z' } };
    answer = () => Response.json(usage);
    expect(await fia.notes.getUsage()).toEqual(usage);
    expect(seen).toMatchObject([{ method: 'GET', url: 'https://fia.li/api/tainik/usage', auth: 'Bearer jwt' }]);
  });

  it('a cut link does not burn the note', async () => {
    const { key } = await siteLock(text);
    for (const link of [`https://fia.li/s/${id}`, `https://fia.li/s/${id}#${key.slice(0, -1)}`, `https://fia.li/s/#${key}`, '']) {
      await expect(fia.notes.open(link)).rejects.toMatchObject({ code: SdkErrorCode.VALIDATION_ERROR });
    }
    expect(seen).toEqual([]);
  });

  it('a note that is gone, and a key that does not fit', async () => {
    const [one, two] = [await siteLock(text), await siteLock(text)];
    answer = () => Response.json({ message: 'Note not found or already read' }, { status: 404 });
    const link = `https://fia.li/s/${id}#${two.key}`;
    await expect(fia.notes.open(link)).rejects.toMatchObject({ code: SdkErrorCode.NOT_FOUND });
    expect(await fia.notes.exists(link)).toBe(false);
    answer = () => Response.json({ exists: true });
    expect(await fia.notes.exists(link)).toBe(true);
    answer = () => Response.json({ ciphertext: one.ciphertext });
    await expect(fia.notes.open(link)).rejects.toThrow('does not fit');
  });
});
