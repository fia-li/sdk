/*
 * Notes that burn after reading. The text is encrypted here and the key stays in the part of the link after #,
 * which is never sent anywhere, so Fia Li keeps only bytes it cannot read. Same format as on fia.li.
 */
import { fromBase64, segment, toBase64, toBase64Url } from '../encoding.js';
import { SdkError, SdkErrorCode } from '../errors.js';
import type { HttpClient } from '../http.js';
import type { CreateNoteOptions, CreatedNote, NotesUsage } from '../types/index.js';

const IV_BYTES = 12;
const LINK = /\/s\/([^/?#]+)#([\w-]{43})$/;

export class NotesModule {
  constructor(private readonly http: HttpClient) {}

  /** Encrypt a text and get the link. Whoever has the link can read the note, once */
  async create(text: string, options: CreateNoteOptions = {}): Promise<CreatedNote> {
    const key = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(key, 'encrypt'), new TextEncoder().encode(text));

    const sealed = new Uint8Array(IV_BYTES + body.byteLength);
    sealed.set(iv);
    sealed.set(new Uint8Array(body), IV_BYTES);

    const note = await this.http.post<Omit<CreatedNote, 'link'>>(this.path, { ciphertext: toBase64(sealed), ttlHours: options.ttlHours ?? 24 });
    return { ...note, link: `${this.http.siteUrl}/s/${segment(note.id)}#${toBase64Url(key)}` };
  }

  /** Is the note still there? Does not burn it */
  async exists(link: string): Promise<boolean> {
    try {
      return (await this.http.get<{ exists: boolean }>(this.one(readLink(link).id))).exists;
    } catch (error) {
      if (error instanceof SdkError && error.isNotFound) return false;
      throw error;
    }
  }

  /** Read a note by its link. It burns: a second call throws NOT_FOUND */
  async open(link: string): Promise<string> {
    /* A cut link must not burn the note, so the key is checked before the server is asked */
    const { id, key } = readLink(link);
    const { ciphertext } = await this.http.post<{ ciphertext: string }>(`${this.one(id)}/reveal`);
    try {
      const sealed = fromBase64(ciphertext);
      const text = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: sealed.subarray(0, IV_BYTES) }, await importKey(key, 'decrypt'), sealed.subarray(IV_BYTES),
      );
      return new TextDecoder().decode(text);
    } catch (cause) {
      throw new SdkError(SdkErrorCode.VALIDATION_ERROR, 'The key in the link does not fit. The note is burnt', 0, undefined, { cause });
    }
  }

  /** How many notes you have made today, beside the limit of your plan */
  async getUsage(): Promise<NotesUsage> {
    return this.http.get<NotesUsage>(`${this.http.siteUrl}/api/tainik/usage`);
  }

  private get path(): string {
    return `${this.http.siteUrl}/api/tainik/notes`;
  }

  private one(id: string): string {
    return `${this.path}/${segment(id)}`;
  }
}

function readLink(link: string): { id: string; key: Uint8Array<ArrayBuffer> } {
  const [, id, key] = LINK.exec(link.trim()) ?? [];
  if (!id || !key) throw new SdkError(SdkErrorCode.VALIDATION_ERROR, 'This is not a whole link to a note: https://fia.li/s/<id>#<key>');
  return { id: decoded(id), key: fromBase64(key) };
}

function decoded(id: string): string {
  try {
    return decodeURIComponent(id);
  } catch {
    throw new SdkError(SdkErrorCode.VALIDATION_ERROR, 'This link to a note is damaged');
  }
}

function importKey(key: Uint8Array<ArrayBuffer>, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', key, 'AES-GCM', false, [usage]);
}
