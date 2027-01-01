// SPDX-License-Identifier: MIT
// Text helpers shared by reading, matching and writing. Every rule here is the same in the PHP adapter and the reference.

/** Trims only the ASCII blanks (space, tab, LF, VT, FF, CR), the same set in every language that reads the query. */
export function trimAscii(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && isBlank(text.charCodeAt(start))) start++;
  while (end > start && isBlank(text.charCodeAt(end - 1))) end--;
  return text.slice(start, end);
}

function isBlank(code: number): boolean {
  return code === 0x20 || (code >= 0x09 && code <= 0x0d);
}

/** The number of characters (code points), not UTF-16 units, so a limit means the same as mb_strlen in PHP. */
export function charCount(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i++;
    }
    count++;
  }
  return count;
}

/** True when the text has no lone surrogate, so it can be written as UTF-8. */
export function isWellFormed(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return false;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
}

const COMBINING = /[\u0300-\u036f]/g;
const canNormalize = typeof ''.normalize === 'function';

/** Lower case with accents taken off (é matches e), for search, contains and starts in memory. */
export function fold(text: string): string {
  const plain = canNormalize ? text.normalize('NFD').replace(COMBINING, '') : text;
  return plain.toLowerCase();
}

/**
 * Decodes one part of a query: + is a space, %XX a byte; the bytes must be valid UTF-8 with no U+0000, which PostgreSQL cannot
 * hold in a text and fails on. Returns null when they are not.
 */
export function decodePart(part: string): string | null {
  try {
    const text = decodeURIComponent(part.replace(/\+/g, ' '));
    return text.indexOf('\u0000') < 0 ? text : null;
  } catch {
    return null;
  }
}

/** Percent-encodes everything but the unreserved signs of RFC 3986 (A-Z a-z 0-9 - . _ ~), with capital hex digits. */
export function encodePart(text: string): string {
  return encodeURIComponent(text).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}
