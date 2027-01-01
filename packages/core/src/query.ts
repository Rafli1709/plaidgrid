// SPDX-License-Identifier: MIT
// Query format v1: reading what a visitor asked for (every value checked, a wrong one left out and reported, never thrown) and
// writing it back in its normal form. The rules are pinned by spec/cases and shared with the server adapters.

import type { DefinedTable, Problem, QueryInput, QueryState, ReadResult, SortItem } from './types.ts';
import { defineTable, parseSort, sortText } from './define.ts';
import { charCount, decodePart, encodePart, isWellFormed, trimAscii } from './text.ts';
import { LIST_MAX, MATCH_MAX, TEXT_MAX, checkValue } from './values.ts';

export const PAGE_MAX = 1000000;

/** A broken value: bad percent-encoding, bytes that are not UTF-8, a U+0000, or something that is not text at all. */
const BAD = { bad: true } as const;
type Raw = string | typeof BAD;

/** Splits the input into the values of each name, in order. */
export function parseInput(input: QueryInput): Map<string, Raw[]> {
  const out = new Map<string, Raw[]>();
  const add = (name: string, value: Raw) => {
    const list = out.get(name);
    if (list === undefined) out.set(name, [value]);
    else list.push(value);
  };
  if (typeof input === 'string') {
    const text = input.charAt(0) === '?' ? input.slice(1) : input;
    for (const piece of text.split('&')) {
      if (piece === '') continue;
      const eq = piece.indexOf('=');
      const name = decodePart(eq < 0 ? piece : piece.slice(0, eq));
      if (name === null) continue;
      const value = decodePart(eq < 0 ? '' : piece.slice(eq + 1));
      add(name, value === null ? BAD : value);
    }
    return out;
  }
  if (typeof URLSearchParams !== 'undefined' && input instanceof URLSearchParams) {
    input.forEach((value, name) => add(name, plain(value)));
    return out;
  }
  if (typeof input !== 'object' || input === null) return out;
  for (const name of Object.keys(input)) {
    const value = (input as Record<string, unknown>)[name];
    const values = Array.isArray(value) ? value : [value];
    for (const v of values) add(name, plain(v));
  }
  return out;
}

function plain(value: unknown): Raw {
  if (typeof value === 'string') return isWellFormed(value) && value.indexOf('\u0000') < 0 ? value : BAD;
  if (typeof value === 'number' && isFinite(value)) return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value === undefined || value === null) return '';
  return BAD;
}

/** Reads a query against a definition. Names the definition does not know (and pg_ names) are ignored silently. */
export function readQuery(table: DefinedTable | unknown, input: QueryInput): ReadResult {
  const spec = defineTable(table);
  const params = parseInput(input);
  const problems: Problem[] = [];
  const state: QueryState = { search: '', filters: {}, sort: null, page: 1, perPage: spec.paging.size };

  if (spec.search !== null) {
    const r = readSearch(spec, params.get(spec.search.name) ?? []);
    if (r.problem) problems.push(r.problem);
    else state.search = r.value;
  }
  for (const filter of spec.filters) {
    const r = readFilter(spec, filter.name, params.get(filter.name) ?? []);
    if (r.problem) problems.push(r.problem);
    else if (r.value !== null) state.filters[filter.name] = r.value;
  }
  const sort = readSortParam(spec, params.get('sort') ?? []);
  if (sort.problem) problems.push(sort.problem);
  else state.sort = sort.value;
  const page = readPage(params.get('page') ?? []);
  if (page.problem) problems.push(page.problem);
  state.page = page.value;
  const size = readPerPage(spec, params.get('per_page') ?? []);
  if (size.problem) problems.push(size.problem);
  state.perPage = size.value;
  return { state, problems };
}

function once(values: Raw[]): Raw | undefined {
  return values.length === 0 ? undefined : values[0];
}

export function readSearch(spec: DefinedTable, values: Raw[]): { value: string; problem?: Problem } {
  const param = spec.search === null ? 'q' : spec.search.name;
  if (values.length > 1) return { value: '', problem: { param, code: 'bad_value', reason: 'given more than once' } };
  const raw = once(values);
  if (raw === undefined) return { value: '' };
  if (typeof raw !== 'string') return { value: '', problem: { param, code: 'bad_value', reason: 'not valid text' } };
  const text = trimAscii(raw);
  const max = spec.search === null ? 100 : spec.search.maxLength;
  if (charCount(text) > max) return { value: '', problem: { param, code: 'too_long', reason: 'longer than ' + max + ' characters' } };
  return { value: text };
}

export function readFilter(spec: DefinedTable, name: string, values: Raw[]): { value: string | string[] | null; problem?: Problem } {
  const filter = spec.filters.find((f) => f.name === name);
  if (filter === undefined) throw new Error('No filter named "' + name + '" in this table');
  const column = spec.columns.find((c) => c.id === filter.column)!;
  const longest = filter.op === 'contains' || filter.op === 'starts' ? MATCH_MAX : TEXT_MAX;
  const fail = (code: Problem['code'], reason: string) => ({ value: null, problem: { param: name, code, reason } });
  if (filter.op === 'in') {
    for (const v of values) if (v === BAD) return fail('bad_value', 'not valid text');
    // One value is a comma list; a parameter given more than once has one item per value, never split.
    const pieces = values.length === 1 ? (values[0] as string).split(',') : (values as string[]);
    const items: string[] = [];
    for (const p of pieces) {
      const t = trimAscii(p);
      if (t !== '') items.push(t);
    }
    if (items.length === 0) return { value: null };
    if (items.length > LIST_MAX) return fail('too_many', 'more than ' + LIST_MAX + ' values');
    const out: string[] = [];
    for (const item of items) {
      const r = checkValue(item, column.kind, column.allowed, longest, charCount);
      if (r.code) return fail(r.code, r.reason!);
      if (out.indexOf(r.value!) < 0) out.push(r.value!);
    }
    return { value: out };
  }
  if (values.length === 0) return { value: null };
  if (values.length > 1) return fail('bad_value', 'given more than once');
  if (values[0] === BAD) return fail('bad_value', 'not valid text');
  const text = trimAscii(values[0] as string);
  if (text === '') return { value: null };
  const r = checkValue(text, column.kind, column.allowed, longest, charCount);
  if (r.code) return fail(r.code, r.reason!);
  return { value: r.value! };
}

export function readSortParam(spec: DefinedTable, values: Raw[]): { value: SortItem[] | null; problem?: Problem } {
  const problem: Problem = { param: 'sort', code: 'bad_sort', reason: 'not columns that can be sorted' };
  if (values.length > 1 || values[0] === BAD) return { value: null, problem };
  const raw = once(values);
  if (raw === undefined) return { value: null };
  const text = trimAscii(raw as string);
  if (text === '') return { value: null };
  const parsed = parseSort(text, spec.columns, spec.sort.maxColumns);
  if (parsed === null) return { value: null, problem };
  return { value: sameSort(parsed, spec.sort.default) ? null : parsed };
}

export function sameSort(a: readonly SortItem[], b: readonly SortItem[]): boolean {
  return sortText(a) === sortText(b);
}

export function readPage(values: Raw[]): { value: number; problem?: Problem } {
  const problem: Problem = { param: 'page', code: 'bad_page', reason: 'not a page number from 1 to 1000000' };
  if (values.length > 1 || values[0] === BAD) return { value: 1, problem };
  const raw = once(values);
  if (raw === undefined) return { value: 1 };
  const text = trimAscii(raw as string);
  if (text === '') return { value: 1 };
  if (!/^[0-9]{1,7}$/.test(text)) return { value: 1, problem };
  const n = Number(text);
  return n >= 1 && n <= PAGE_MAX ? { value: n } : { value: 1, problem };
}

export function readPerPage(spec: DefinedTable, values: Raw[]): { value: number; problem?: Problem } {
  const { size, maxSize } = spec.paging;
  const bad: Problem = { param: 'per_page', code: 'bad_per_page', reason: 'not a number of rows' };
  if (values.length > 1 || values[0] === BAD) return { value: size, problem: bad };
  const raw = once(values);
  if (raw === undefined) return { value: size };
  const text = trimAscii(raw as string);
  if (text === '') return { value: size };
  if (!/^[0-9]{1,18}$/.test(text) || /^0+$/.test(text)) return { value: size, problem: bad };
  const digits = text.replace(/^0+/, '');
  if (digits.length > 4 || Number(digits) > maxSize) return { value: maxSize, problem: { param: 'per_page', code: 'per_page_capped', reason: 'too big, using ' + maxSize } };
  return { value: Number(digits) };
}

/** Writes the state in its normal form: search, filters in definition order, sort, page, per_page; defaults left out. */
export function writeQuery(table: DefinedTable | unknown, state: QueryState): string {
  const spec = defineTable(table);
  const parts: string[] = [];
  if (spec.search !== null && state.search !== '') parts.push(encodePart(spec.search.name) + '=' + encodePart(state.search));
  for (const filter of spec.filters) {
    const value = state.filters[filter.name];
    if (value === undefined) continue;
    const name = encodePart(filter.name);
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      if (value.some((v) => v.indexOf(',') >= 0)) {
        // Repeated, so no item is split; a single item gets a blank second parameter, which reading drops.
        for (const v of value.length > 1 ? value : value.concat([''])) parts.push(name + '=' + encodePart(v));
      } else {
        parts.push(name + '=' + value.map(encodePart).join(','));
      }
    } else {
      parts.push(name + '=' + encodePart(value));
    }
  }
  if (state.sort !== null && !sameSort(state.sort, spec.sort.default)) parts.push('sort=' + sortText(state.sort));
  if (state.page !== 1) parts.push('page=' + state.page);
  if (state.perPage !== spec.paging.size) parts.push('per_page=' + state.perPage);
  return parts.join('&');
}
