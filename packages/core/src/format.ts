// SPDX-License-Identifier: MIT
// The text a cell shows: Intl formats with the table's locale, and plain text where Intl is missing.

import type { DefinedColumn } from './types.ts';
import { isEmpty } from './rows.ts';
import { boolValue, dateText, numberText } from './values.ts';

export type Formatter = (value: unknown) => string;

function hasIntl(): boolean {
  return typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function';
}

/** Raw text: a number in normal form, a date as YYYY-MM-DD, true or false, else the text itself. Empty is "". */
export function rawText(column: DefinedColumn, value: unknown): string {
  if (isEmpty(value)) return '';
  switch (column.kind) {
    case 'int':
    case 'decimal':
      return typeof value === 'string' ? value : (numberText(value) ?? String(value));
    case 'date':
      return dateText(value) ?? String(value);
    case 'bool': {
      const b = boolValue(value);
      return b === null ? String(value) : b ? 'true' : 'false';
    }
    default:
      return String(value);
  }
}

export function makeFormatter(column: DefinedColumn, locale: string | undefined): Formatter {
  const raw = (v: unknown) => rawText(column, v);
  if (column.format === 'plain' || column.kind === 'text' || column.kind === 'bool' || !hasIntl()) return raw;
  if (column.format === 'date') {
    const f = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
    return (v) => {
      const d = dateText(v);
      if (d === null) return raw(v);
      return f.format(new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))));
    };
  }
  let options: Intl.NumberFormatOptions;
  switch (column.format) {
    case 'decimal2':
      options = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
      break;
    case 'idr':
      options = { style: 'currency', currency: 'IDR' };
      break;
    case 'percent':
      options = { style: 'percent', maximumFractionDigits: 2 };
      break;
    default:
      options = { maximumFractionDigits: column.kind === 'decimal' ? 6 : 0 };
  }
  const f = new Intl.NumberFormat(locale, options);
  return (v) => {
    const n = numberText(v);
    if (n === null) return raw(v);
    // Newer engines format a decimal text exactly; older ones read it as a Number first.
    return f.format(n as unknown as number);
  };
}
