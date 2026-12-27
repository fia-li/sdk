import { SdkError, SdkErrorCode } from './errors.js';

/* Bytes and text without Buffer: the package runs in browsers, Node, Bun and Workers */

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Reads both alphabets. Throws on anything else */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
}

/** One segment of a path. The dots are not encoded by anything, and the address folds them: `..` instead of an id would name another call */
export function segment(value: string): string {
  if (value === '' || value === '.' || value === '..') throw new SdkError(SdkErrorCode.VALIDATION_ERROR, `"${value}" is not an id`);
  return encodeURIComponent(value);
}
