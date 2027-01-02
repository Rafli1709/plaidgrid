// SPDX-License-Identifier: MIT
// defineTable(): checks a table definition once, where the page is written, and throws at once, naming the field, when it
// cannot work. The result is frozen and copied value by value, so a caller cannot change a checked list later.

import type { DefinedTable, Format, Kind, Op, SortItem, TableSpec } from './types.ts';
import { trimAscii } from './text.ts';

export class TableSpecError extends Error {
  readonly field: string;
  constructor(field: string, message: string) {
    super(field + ': ' + message);
    this.name = 'TableSpecError';
    this.field = field;
  }
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const DB_COLUMN = /^[A-Za-z_][A-Za-z0-9_]{0,63}(\.[A-Za-z_][A-Za-z0-9_]{0,63})?$/;
const KINDS: readonly Kind[] = ['text', 'int', 'decimal', 'date', 'bool'];
const OPS: readonly Op[] = ['eq', 'in', 'gt', 'gte', 'lt', 'lte', 'contains', 'starts'];
const ALIGNS = ['start', 'center', 'end'];
const FORMATS: readonly Format[] = ['plain', 'number', 'decimal2', 'idr', 'percent', 'date'];
const NUMBER_FORMATS = ['number', 'decimal2', 'idr', 'percent'];
const RESERVED = ['sort', 'page', 'per_page'];
const COLUMN_KEYS = ['id', 'title', 'kind', 'dbColumn', 'allowed', 'sortBy', 'sortable', 'searchable', 'align', 'format', 'hidden', 'priority', 'width', 'editable', 'required', 'pin'];
const SIZE_MAX = 1000;
const DEFINED = new WeakSet<object>();

/** True for a definition that defineTable() made. */
export function isDefined(value: unknown): value is DefinedTable {
  return typeof value === 'object' && value !== null && DEFINED.has(value);
}

export function defineTable(json: TableSpec | unknown): DefinedTable {
  if (isDefined(json)) return json;
  const spec = record(json, 'table');
  onlyKeys(spec, ['v', 'rowId', 'columns', 'search', 'filters', 'sort', 'paging'], 'table');
  if (spec.v !== 1) throw new TableSpecError('v', 'must be 1 (this is plaidgrid format v1)');

  const rawColumns = list(spec.columns, 'columns');
  if (rawColumns.length === 0) throw new TableSpecError('columns', 'needs at least one column');
  const columns: DefinedTable['columns'][number][] = [];
  const byId: Record<string, DefinedTable['columns'][number]> = {};
  for (let i = 0; i < rawColumns.length; i++) {
    const where = 'columns[' + i + ']';
    const c = record(rawColumns[i], where);
    onlyKeys(c, COLUMN_KEYS, where);
    const id = name(c.id, where + '.id');
    if (Object.prototype.hasOwnProperty.call(byId, id)) throw new TableSpecError(where + '.id', 'the column "' + id + '" is given twice');
    if (typeof c.title !== 'string' || c.title === '') throw new TableSpecError(where + '.title', 'must be text that is not empty');
    const kind = oneOf(c.kind, KINDS, where + '.kind') as Kind;
    const column: Record<string, unknown> = {
      id,
      title: c.title,
      kind,
      sortable: flag(c.sortable, where + '.sortable'),
      searchable: flag(c.searchable, where + '.searchable'),
      hidden: flag(c.hidden, where + '.hidden'),
      editable: flag(c.editable, where + '.editable'),
      required: flag(c.required, where + '.required'),
      align: c.align === undefined ? (kind === 'int' || kind === 'decimal' ? 'end' : 'start') : oneOf(c.align, ALIGNS, where + '.align'),
      format: c.format === undefined ? defaultFormat(kind) : oneOf(c.format, FORMATS, where + '.format'),
    };
    if (column.searchable && kind !== 'text') throw new TableSpecError(where + '.searchable', 'only a text column can be part of the search');
    if (column.required && !column.editable) throw new TableSpecError(where + '.required', 'is for an editable column');
    const format = column.format as string;
    if (NUMBER_FORMATS.indexOf(format) >= 0 && kind !== 'int' && kind !== 'decimal') throw new TableSpecError(where + '.format', 'the format "' + format + '" is for int and decimal columns');
    if (format === 'date' && kind !== 'date') throw new TableSpecError(where + '.format', 'the format "date" is for date columns');
    if (c.dbColumn !== undefined) {
      if (typeof c.dbColumn !== 'string' || !DB_COLUMN.test(c.dbColumn)) throw new TableSpecError(where + '.dbColumn', 'must be a column name, or table.column');
      column.dbColumn = c.dbColumn;
    }
    if (c.allowed !== undefined) {
      if (kind !== 'text') throw new TableSpecError(where + '.allowed', 'a list of allowed values is only for text columns');
      column.allowed = allowedList(c.allowed, where + '.allowed');
    }
    if (c.sortBy !== undefined) {
      column.sortBy = oneOf(c.sortBy, ['allowed'], where + '.sortBy');
      if (!column.allowed) throw new TableSpecError(where + '.sortBy', 'needs the list of allowed values');
    }
    if (c.priority !== undefined) {
      if (c.priority !== 1 && c.priority !== 2 && c.priority !== 3) throw new TableSpecError(where + '.priority', 'must be 1, 2 or 3');
      column.priority = c.priority;
    }
    if (c.width !== undefined) {
      if (typeof c.width !== 'number' || !isFinite(c.width) || c.width <= 0) throw new TableSpecError(where + '.width', 'must be a number of pixels above 0');
      column.width = c.width;
    }
    if (c.pin !== undefined) column.pin = oneOf(c.pin, ['start', 'end'], where + '.pin');
    const frozen = Object.freeze(column) as unknown as DefinedTable['columns'][number];
    columns.push(frozen);
    byId[id] = frozen;
  }

  if (typeof spec.rowId !== 'string' || !Object.prototype.hasOwnProperty.call(byId, spec.rowId)) throw new TableSpecError('rowId', 'must name one of the columns');
  const rowKind = byId[spec.rowId].kind;
  if (rowKind !== 'int' && rowKind !== 'text') throw new TableSpecError('rowId', 'the row id column must be an int or text column');
  if (byId[spec.rowId].editable) throw new TableSpecError('columns[' + columns.indexOf(byId[spec.rowId]) + '].editable', 'the row id cannot be edited');

  let search: DefinedTable['search'] = null;
  const searchable = columns.some((c) => c.searchable);
  if (spec.search !== undefined) {
    const s = record(spec.search, 'search');
    onlyKeys(s, ['name', 'maxLength'], 'search');
    if (!searchable) throw new TableSpecError('search', 'needs at least one searchable column');
    const searchName = s.name === undefined ? 'q' : name(s.name, 'search.name');
    paramName(searchName, 'search.name');
    const maxLength = s.maxLength === undefined ? 100 : whole(s.maxLength, 1, 200, 'search.maxLength');
    search = Object.freeze({ name: searchName, maxLength });
  } else if (searchable) {
    search = Object.freeze({ name: 'q', maxLength: 100 });
  }

  const filters: DefinedTable['filters'][number][] = [];
  if (spec.filters !== undefined) {
    const raw = list(spec.filters, 'filters');
    const names: Record<string, true> = {};
    for (let i = 0; i < raw.length; i++) {
      const where = 'filters[' + i + ']';
      const f = record(raw[i], where);
      onlyKeys(f, ['name', 'column', 'op'], where);
      const filterName = name(f.name, where + '.name');
      paramName(filterName, where + '.name');
      if (search !== null && filterName === search.name) throw new TableSpecError(where + '.name', 'is the name of the search');
      if (names[filterName]) throw new TableSpecError(where + '.name', 'the filter "' + filterName + '" is given twice');
      names[filterName] = true;
      if (typeof f.column !== 'string' || !Object.prototype.hasOwnProperty.call(byId, f.column)) throw new TableSpecError(where + '.column', 'is not one of the columns');
      const op = oneOf(f.op, OPS, where + '.op') as Op;
      const kind = byId[f.column].kind;
      if ((op === 'contains' || op === 'starts') && kind !== 'text') throw new TableSpecError(where + '.op', op + ' needs a text column, not ' + kind);
      if ((op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte') && kind !== 'int' && kind !== 'decimal' && kind !== 'date') throw new TableSpecError(where + '.op', op + ' needs an int, decimal or date column, not ' + kind);
      if (op === 'in' && kind === 'bool') throw new TableSpecError(where + '.op', 'in is not for a bool column: use eq');
      filters.push(Object.freeze({ name: filterName, column: f.column, op }));
    }
  }

  let maxColumns = 3;
  let defaultSort: SortItem[] = [];
  if (spec.sort !== undefined) {
    const s = record(spec.sort, 'sort');
    onlyKeys(s, ['default', 'maxColumns'], 'sort');
    if (s.maxColumns !== undefined) maxColumns = whole(s.maxColumns, 1, 3, 'sort.maxColumns');
    if (s.default !== undefined) {
      if (typeof s.default !== 'string') throw new TableSpecError('sort.default', 'must be text like "-due" or "client,-due"');
      const parsed = parseSort(s.default, columns, maxColumns);
      if (parsed === null) throw new TableSpecError('sort.default', 'must name sortable columns, at most ' + maxColumns + ', each once, like "-due"');
      defaultSort = parsed;
    }
  }

  let size = 20;
  let maxSize = 100;
  if (spec.paging !== undefined) {
    const p = record(spec.paging, 'paging');
    onlyKeys(p, ['size', 'maxSize'], 'paging');
    if (p.size !== undefined) size = whole(p.size, 1, SIZE_MAX, 'paging.size');
    maxSize = p.maxSize === undefined ? Math.max(size, 100) : whole(p.maxSize, size, SIZE_MAX, 'paging.maxSize');
  }

  const defined: DefinedTable = Object.freeze({
    v: 1 as const,
    rowId: spec.rowId,
    columns: Object.freeze(columns),
    search,
    filters: Object.freeze(filters),
    sort: Object.freeze({ default: Object.freeze(defaultSort.map((s) => Object.freeze(s))), maxColumns }),
    paging: Object.freeze({ size, maxSize }),
    source: deepFreeze(JSON.parse(JSON.stringify(json))) as TableSpec,
  });
  DEFINED.add(defined);
  return defined;
}

/** Reads "-due,client": the columns must be sortable, each once, at most maxColumns. Null when it is not like that. */
export function parseSort(text: string, columns: DefinedTable['columns'], maxColumns: number): SortItem[] | null {
  const out: SortItem[] = [];
  const tokens = text.split(',');
  if (tokens.length > maxColumns) return null;
  for (const token of tokens) {
    const desc = token.charAt(0) === '-';
    const id = desc ? token.slice(1) : token;
    let found = false;
    for (const c of columns) if (c.id === id && c.sortable) found = true;
    if (!found) return null;
    for (const s of out) if (s.column === id) return null;
    out.push({ column: id, desc });
  }
  return out;
}

export function sortText(sort: readonly SortItem[]): string {
  return sort.map((s) => (s.desc ? '-' : '') + s.column).join(',');
}

function defaultFormat(kind: Kind): Format {
  if (kind === 'int' || kind === 'decimal') return 'number';
  if (kind === 'date') return 'date';
  return 'plain';
}

function record(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TableSpecError(where, 'must be an object');
  return value as Record<string, unknown>;
}

function list(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) throw new TableSpecError(where, 'must be a list');
  return value;
}

function onlyKeys(value: Record<string, unknown>, keys: readonly string[], where: string): void {
  for (const key of Object.keys(value)) {
    if (keys.indexOf(key) < 0) throw new TableSpecError(where === 'table' ? key : where + '.' + key, 'is not a field of a plaidgrid v1 definition');
  }
}

function name(value: unknown, where: string): string {
  if (typeof value !== 'string' || !NAME.test(value)) throw new TableSpecError(where, 'must be 1 to 64 letters, digits or _, not starting with a digit');
  return value;
}

function paramName(value: string, where: string): void {
  if (RESERVED.indexOf(value) >= 0) throw new TableSpecError(where, '"' + value + '" is used by the table itself (sort, page, per_page)');
  if (value.slice(0, 3) === 'pg_') throw new TableSpecError(where, 'names starting with pg_ are kept for later versions');
}

function oneOf(value: unknown, options: readonly string[], where: string): string {
  if (typeof value !== 'string' || options.indexOf(value) < 0) throw new TableSpecError(where, 'must be one of ' + options.join(', '));
  return value;
}

function flag(value: unknown, where: string): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw new TableSpecError(where, 'must be true or false');
  return value;
}

function whole(value: unknown, min: number, max: number, where: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new TableSpecError(where, 'must be a whole number from ' + min + ' to ' + max);
  return value;
}

function allowedList(value: unknown, where: string): readonly string[] {
  const raw = list(value, where);
  if (raw.length === 0) throw new TableSpecError(where, 'needs at least one value');
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    if (typeof v !== 'string' || v === '' || trimAscii(v) !== v) throw new TableSpecError(where + '[' + i + ']', 'must be text that is not empty and has no blank at its ends');
    if (out.indexOf(v) >= 0) throw new TableSpecError(where + '[' + i + ']', 'the value "' + v + '" is given twice');
    out.push(v);
  }
  return Object.freeze(out);
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
    Object.freeze(value);
  }
  return value;
}
