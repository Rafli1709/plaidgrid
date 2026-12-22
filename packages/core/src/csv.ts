// SPDX-License-Identifier: MIT
// CSV as RFC 4180 with CRLF line ends. A text cell that a spreadsheet would run as a formula gets a leading '.

import type { DefinedColumn } from './types.ts';

const FORMULA_START = ['=', '+', '-', '@', '\t', '\r'];

export function csvCell(text: string, guard: boolean): string {
  let out = text;
  if (guard && out !== '' && FORMULA_START.indexOf(out.charAt(0)) >= 0) out = "'" + out;
  if (/[",\r\n]/.test(out)) out = '"' + out.replace(/"/g, '""') + '"';
  return out;
}

/** The whole file: a header line of titles, then one line per row, each line ending in CRLF. */
export function csvText(columns: readonly DefinedColumn[], lines: string[][], bom: boolean): string {
  let out = bom ? '\ufeff' : '';
  out += columns.map((c) => csvCell(c.title, true)).join(',') + '\r\n';
  for (const cells of lines) out += cells.map((text, i) => csvCell(text, columns[i].kind === 'text')).join(',') + '\r\n';
  return out;
}
