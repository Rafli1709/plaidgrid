// SPDX-License-Identifier: MIT
// Checking one value for its kind, its normal form, and comparing numbers exactly (never as floats).

import type { Kind, ProblemCode } from './types.ts';

export const TEXT_MAX = 200;
export const MATCH_MAX = 100;
export const LIST_MAX = 50;

const INT = /^-?[0-9]{1,18}$/;
const DECIMAL = /^-?[0-9]{1,18}(\.[0-9]{1,6})?$/;
const DATE = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;
const BOOLS: Record<string, boolean> = { '1': true, true: true, yes: true, on: true, '0': false, false: false, no: false, off: false };

export interface Checked {
  value?: string;
  code?: ProblemCode;
  reason?: string;
}

/**
 * Checks a trimmed, non-blank value. Text is kept as it is; numbers, dates and yes/no get their normal form
 * (`030` is `30`, `2.50` is `2.5`, `YES` is `true`).
 */
export function checkValue(text: string, kind: Kind, allowed: readonly string[] | undefined, longest: number, count: (s: string) => number): Checked {
  switch (kind) {
    case 'text':
      if (count(text) > longest) return { code: 'too_long', reason: 'longer than ' + longest + ' characters' };
      if (allowed !== undefined && allowed.indexOf(text) < 0) return { code: 'not_allowed', reason: 'not one of the allowed values' };
      return { value: text };
    case 'int':
      return INT.test(text) ? { value: normalDecimal(text) } : { code: 'bad_value', reason: 'not a whole number' };
    case 'decimal':
      return DECIMAL.test(text) ? { value: normalDecimal(text) } : { code: 'bad_value', reason: 'not a number like 12.50' };
    case 'date':
      return isDate(text) ? { value: text } : { code: 'bad_value', reason: 'not a date like 2026-11-17' };
    case 'bool': {
      const word = /^[\x00-\x7f]*$/.test(text) ? text.toLowerCase() : text;
      return Object.prototype.hasOwnProperty.call(BOOLS, word)
        ? { value: BOOLS[word] ? 'true' : 'false' }
        : { code: 'bad_value', reason: 'not true or false' };
    }
  }
}

/** The text without the zeros at its end. Counted from the end: /0+$/ takes seconds on a text with very many zeros inside. */
function dropEndZeros(text: string): string {
  let end = text.length;
  while (end > 0 && text.charAt(end - 1) === '0') end--;
  return text.slice(0, end);
}

export function normalDecimal(text: string): string {
  const negative = text.charAt(0) === '-';
  const body = negative ? text.slice(1) : text;
  const dot = body.indexOf('.');
  let whole = (dot < 0 ? body : body.slice(0, dot)).replace(/^0+/, '');
  const fraction = dot < 0 ? '' : dropEndZeros(body.slice(dot + 1));
  if (whole === '') whole = '0';
  const out = fraction === '' ? whole : whole + '.' + fraction;
  return negative && out !== '0' ? '-' + out : out;
}

export function isDate(text: string): boolean {
  const m = DATE.exec(text);
  if (m === null) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= days;
}

export function readBool(text: string): boolean | null {
  const word = text.toLowerCase();
  return Object.prototype.hasOwnProperty.call(BOOLS, word) ? BOOLS[word] : null;
}

const PLAIN_NUMBER = /^-?[0-9]+(\.[0-9]+)?$/;

/** A row's value as an exact decimal text in normal form, or null when it is empty or not a number. */
export function numberText(value: unknown): string | null {
  if (typeof value === 'number') {
    if (!isFinite(value)) return null;
    return normalDecimal(expand(value));
  }
  if (typeof value === 'bigint') return normalDecimal(String(value));
  if (typeof value === 'string') {
    const text = value.trim();
    return PLAIN_NUMBER.test(text) ? normalDecimal(text) : null;
  }
  return null;
}

/** Writes a number without an exponent: 1e-7 is 0.0000001 and 1e21 is 1000000000000000000000. */
function expand(n: number): string {
  const text = String(n);
  const e = text.indexOf('e');
  if (e < 0) return text;
  const negative = text.charAt(0) === '-';
  const mantissa = text.slice(negative ? 1 : 0, e);
  const exponent = Number(text.slice(e + 1));
  const dot = mantissa.indexOf('.');
  const digits = mantissa.replace('.', '');
  const point = (dot < 0 ? mantissa.length : dot) + exponent;
  let out: string;
  if (point <= 0) out = '0.' + '0'.repeat(-point) + digits;
  else if (point >= digits.length) out = digits + '0'.repeat(point - digits.length);
  else out = digits.slice(0, point) + '.' + digits.slice(point);
  return (negative ? '-' : '') + out;
}

/** Compares two decimal texts in normal form exactly: -1, 0 or 1. */
export function compareDecimal(a: string, b: string): number {
  const na = a.charAt(0) === '-';
  const nb = b.charAt(0) === '-';
  if (na !== nb) return na ? -1 : 1;
  const c = compareMagnitude(na ? a.slice(1) : a, nb ? b.slice(1) : b);
  return na ? -c : c;
}

function compareMagnitude(a: string, b: string): number {
  const da = a.indexOf('.');
  const db = b.indexOf('.');
  const wa = da < 0 ? a : a.slice(0, da);
  const wb = db < 0 ? b : b.slice(0, db);
  if (wa.length !== wb.length) return wa.length < wb.length ? -1 : 1;
  if (wa !== wb) return wa < wb ? -1 : 1;
  let fa = da < 0 ? '' : a.slice(da + 1);
  let fb = db < 0 ? '' : b.slice(db + 1);
  const width = Math.max(fa.length, fb.length);
  while (fa.length < width) fa += '0';
  while (fb.length < width) fb += '0';
  return fa === fb ? 0 : fa < fb ? -1 : 1;
}

/** A row's date value as YYYY-MM-DD, or null. A Date object is read in the local time zone. */
export function dateText(value: unknown): string | null {
  if (typeof value === 'string') {
    const text = value.trim().slice(0, 10);
    return isDate(text) ? text : null;
  }
  if (value instanceof Date && !isNaN(value.getTime())) {
    const pad = (n: number, w: number) => String(n).padStart(w, '0');
    return pad(value.getFullYear(), 4) + '-' + pad(value.getMonth() + 1, 2) + '-' + pad(value.getDate(), 2);
  }
  return null;
}

/** A row's yes/no value, or null. */
export function boolValue(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === 0) return value === 1;
  if (typeof value === 'string') return readBool(value.trim());
  return null;
}
