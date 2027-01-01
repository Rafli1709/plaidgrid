// SPDX-License-Identifier: MIT
// CSV as RFC 4180 with CRLF line ends. A cell that a spreadsheet would run as a formula gets a leading '; a real number, which
// may start with a minus, is left as it is.

import type { DefinedColumn } from './types.ts';
import { comparable } from './rows.ts';

const FORMULA_START = ['=', '+', '-', '@', '\t', '\r'];

export function csvCell(text: string, guard: boolean): string {
  let out = text;
  if (guard && out !== '' && FORMULA_START.indexOf(out.charAt(0)) >= 0) out = "'" + out;
  if (/[",\r\n]/.test(out)) out = '"' + out.replace(/"/g, '""') + '"';
  return out;
}

/** The whole file: a header line of titles, then one line per row, each line ending in CRLF. */
export function csvText(columns: readonly DefinedColumn[], rows: readonly unknown[][], text: (column: DefinedColumn, value: unknown) => string, bom: boolean): string {
  let out = bom ? '\ufeff' : '';
  out += columns.map((c) => csvCell(c.title, true)).join(',') + '\r\n';
  // a value that is not of its column's kind, such as a formula in a number column, is no safer than a text
  const guard = (c: DefinedColumn, value: unknown) => c.kind === 'text' || comparable(c, value) === null;
  for (const values of rows) out += values.map((value, i) => csvCell(text(columns[i], value), guard(columns[i], value))).join(',') + '\r\n';
  return out;
}
