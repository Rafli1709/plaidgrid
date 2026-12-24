// SPDX-License-Identifier: MIT
// Editing: what a changed value may be, by the same rules in the browser, the Node adapter and the PHP adapter. The rules are
// pinned by spec/cases/edit.json.

import type { DefinedColumn, DefinedTable, EditCode, EditProblem, EditRequest } from './types.ts';
import { defineTable } from './define.ts';
import { charCount, isWellFormed, trimAscii } from './text.ts';
import { TEXT_MAX, checkValue, dateText, normalDecimal, numberText } from './values.ts';

/** The most characters an edited text may hold. */
export const EDIT_TEXT_MAX = 10000;

const INT = /^-?[0-9]{1,18}$/;

export type CheckedEdit = { value: string | null; code?: undefined; reason?: undefined } | { value?: undefined; code: EditCode; reason: string };

/** One new value for a column: its normal form, null when it empties the cell, or what is wrong with it. */
export function checkEdit(column: DefinedColumn, input: unknown): CheckedEdit {
  const kind = column.kind;
  let text = '';
  if (typeof input === 'string') {
    if (!isWellFormed(input) || input.indexOf('\u0000') >= 0) return { code: 'bad_value', reason: 'not valid text' };
    text = trimAscii(input);
  } else if (input !== null && input !== undefined) {
    if (kind === 'bool' && typeof input === 'boolean') text = input ? 'true' : 'false';
    else if (kind === 'int' && (typeof input === 'bigint' || Number.isSafeInteger(input))) text = numberText(input)!;
    else if (kind === 'decimal' && (typeof input === 'bigint' || (typeof input === 'number' && isFinite(input)))) text = numberText(input)!;
    else if (kind === 'date' && input instanceof Date && !isNaN(input.getTime())) text = dateText(input)!;
    else return { code: 'bad_value', reason: 'not a ' + kind + ' value' };
  }
  if (text === '') return column.required ? { code: 'required', reason: 'cannot be empty' } : { value: null };
  const r = checkValue(text, kind, column.allowed, EDIT_TEXT_MAX, charCount);
  return r.code ? { code: r.code as EditCode, reason: r.reason! } : { value: r.value! };
}

/**
 * Reads a change sent to a server: { id, changes: { column: value } }, as an object or as its JSON text. Only editable columns
 * are taken and every value is checked; a wrong one is reported, never thrown. Use it only when `problems` is empty.
 */
export function readEdit(table: DefinedTable | unknown, input: unknown): EditRequest {
  const spec = defineTable(table);
  const problems: EditProblem[] = [];
  const out: EditRequest = { id: '', changes: {}, problems };
  let body = input;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  const changes = isRecord(body) && isRecord(body.changes) ? body.changes : null;
  const names = changes ? Object.keys(changes) : [];
  if (!changes || names.length === 0) {
    problems.push({ column: '', code: 'bad_value', reason: 'not { id, changes: { column: value } }' });
    return out;
  }
  const id = rowIdText(spec, (body as Record<string, unknown>).id);
  if (id === null) problems.push({ column: spec.rowId, code: 'bad_value', reason: 'not a row id' });
  else out.id = id;
  // the columns in the definition's order, then the names it does not know
  for (const column of spec.columns) {
    if (!Object.prototype.hasOwnProperty.call(changes, column.id)) continue;
    const r = column.editable ? checkEdit(column, changes[column.id]) : { code: 'not_editable' as const, reason: 'not a column that can be edited', value: undefined };
    if (r.code) problems.push({ column: column.id, code: r.code, reason: r.reason });
    else out.changes[column.id] = r.value;
  }
  for (const name of names) {
    if (!spec.columns.some((c) => c.id === name)) problems.push({ column: name, code: 'not_editable', reason: 'not a column that can be edited' });
  }
  return out;
}

/** The id of the row to change: a whole number for an int row id (its normal form), else the text exactly as it is. */
function rowIdText(spec: DefinedTable, value: unknown): string | null {
  if (spec.columns.some((c) => c.id === spec.rowId && c.kind === 'int')) {
    const text = typeof value === 'string' ? trimAscii(value) : Number.isSafeInteger(value) ? String(value) : '';
    return INT.test(text) ? normalDecimal(text) : null;
  }
  return typeof value === 'string' && value !== '' && isWellFormed(value) && value.indexOf('\u0000') < 0 && charCount(value) <= TEXT_MAX ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
