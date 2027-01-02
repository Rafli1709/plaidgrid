// SPDX-License-Identifier: MIT
// The Node adapter: reads a query or an edit with the core's own rules, then gives back the pieces of a SQL statement. It never
// runs a statement and never puts a visitor's text into the SQL text: column names come only from the checked definition and every
// value is bound as a parameter. The rules are pinned by spec/cases and shared with the PHP adapter.

import { defineTable, pageCount, pageWindow, readEdit as readCoreEdit, readQuery as readCore, writeQuery } from '@plaidgrid/core';
import type { DefinedColumn, DefinedTable, EditProblem, Kind, Problem, QueryInput, QueryState, ServerResponse, SortItem } from '@plaidgrid/core';

export type Dialect = 'mysql' | 'postgres' | 'sqlite';

/** A query that was read and checked. Every value in `state` is in its normal form. */
export interface ServerQuery {
  readonly table: DefinedTable;
  readonly state: Readonly<QueryState>;
  /** What was left out, in reading order; sent back to the browser as `ignored`. */
  readonly problems: readonly Problem[];
  /** The query in its normal form, the same text the core's toQuery() writes. */
  readonly query: string;
}

export interface SqlOptions {
  /** mysql, postgres or sqlite ('postgresql' and 'pgsql' are taken as postgres). */
  dialect: Dialect | 'postgresql' | 'pgsql';
  /** PostgreSQL only: the number of the first placeholder, when the statement already has $1 and so on. Default 1. */
  firstPlaceholder?: number;
}

export interface SqlPieces {
  /** The conditions joined by AND, without the word WHERE; '' when nothing is filtered. */
  where: string;
  /** The values of the placeholders in `where`, in order. */
  values: unknown[];
  /** The ORDER BY list, without the words ORDER BY; it always ends with the row id. */
  orderBy: string;
  /** Rows per page: a whole number the adapter checked. */
  limit: number;
  /** Rows to skip: a whole number the adapter checked. */
  offset: number;
}

export interface Pagination {
  page: number; // moved to the last page when the asked one lies past the end
  pages: number;
  perPage: number;
  total: number;
  from: number; // first row number on the page, 0 when none
  to: number; // last row number on the page, 0 when none
  window: (number | '…')[];
}

/** Reads a query: a string (`a=1&b=2`, the raw query string is best), URLSearchParams, or a plain object. Never throws on a visitor's input. */
export function readQuery(table: DefinedTable | unknown, input: QueryInput): ServerQuery {
  const spec = defineTable(table);
  const { state, problems } = readCore(spec, input ?? '');
  return Object.freeze({
    table: spec,
    state: Object.freeze(state),
    problems: Object.freeze(problems.map((p) => Object.freeze({ ...p }))),
    query: writeQuery(spec, state),
  });
}

/** A change the web table sent, read and checked. */
export interface ServerEdit {
  readonly table: DefinedTable;
  /** The row to change, as a text. */
  readonly id: string;
  /** The new values by column id, in their normal form; null empties the cell. */
  readonly changes: Readonly<Record<string, string | null>>;
  readonly problems: readonly EditProblem[];
  /** Nothing is wrong and there is something to change: only then may it be saved. */
  readonly ok: boolean;
}

export interface UpdatePieces {
  /** The assignments, without the word SET. */
  set: string;
  /** The condition that picks the row, without the word WHERE. */
  where: string;
  /** The values of the placeholders in `set` and then `where`, in order. */
  values: unknown[];
}

/**
 * Reads a change the web table sends, { id, changes: { column: value } }, such as req.body. Only editable columns are taken and
 * every value is checked by the browser's rules; a wrong one is reported, never thrown. Save it only when `ok` is true.
 */
export function readEdit(table: DefinedTable | unknown, body: unknown): ServerEdit {
  const spec = defineTable(table);
  const { id, changes, problems } = readCoreEdit(spec, body);
  return Object.freeze({
    table: spec,
    id,
    changes: Object.freeze(changes),
    problems: Object.freeze(problems.map((p) => Object.freeze(p))),
    ok: problems.length === 0 && Object.keys(changes).length > 0,
  });
}

/**
 * The pieces of an UPDATE for a change. Add your own condition for who may change the row:
 *
 *     const sql = updateSql(spec, edit, { dialect: 'postgres' });
 *     await pool.query('UPDATE invoices SET ' + sql.set + ' WHERE ' + sql.where + ' AND owner_id = $' + (sql.values.length + 1),
 *       [...sql.values, userId]);
 *
 * `table` is the name of the updated table, needed when a dbColumn is written table.column.
 */
export function updateSql(table: DefinedTable | unknown, edit: ServerEdit, options: SqlOptions & { table?: string }): UpdatePieces {
  const spec = defineTable(table);
  if (edit === null || typeof edit !== 'object' || edit.ok !== true) throw new TypeError('updateSql needs an edit from readEdit() with ok true: check it first');
  const dialect = dialectOf(options?.dialect);
  const marks = placeholders(dialect, options.firstPlaceholder);
  const columns = new Map(spec.columns.map((c) => [c.id, c] as const));
  // PostgreSQL and SQLite refuse a table's name in SET, and a column of another table cannot be updated by this statement
  const own = (column: DefinedColumn): string => {
    const parts = (column.dbColumn ?? column.id).split('.');
    if (parts.length === 2 && parts[0] !== options.table) throw new TypeError('the column "' + column.id + '" is in the table "' + parts[0] + '": pass that name as table, or update it with your own statement');
    return columnSql({ ...column, dbColumn: parts[parts.length - 1] }, dialect);
  };
  const set: string[] = [];
  for (const [id, value] of Object.entries(edit.changes)) {
    const column = columns.get(id);
    if (column === undefined || !column.editable) throw new TypeError('"' + id + '" is not an editable column of this table');
    set.push(own(column) + ' = ' + (value === null ? marks.null() : marks.bind(column.kind, value)));
  }
  const key = columns.get(spec.rowId)!;
  const where = own(key) + ' = ' + marks.bind(key.kind, edit.id);
  return { set: set.join(', '), where, values: marks.values };
}

/** The pieces of a SQL statement for the query. Throws only on a wrong dialect or a query that readQuery did not make. */
export function sqlPieces(table: DefinedTable | unknown, query: ServerQuery, options: SqlOptions): SqlPieces {
  const spec = defineTable(table);
  if (query === null || typeof query !== 'object' || query.state === undefined) throw new TypeError('sqlPieces needs the query that readQuery() gave');
  const dialect = dialectOf(options?.dialect);
  const state = query.state;
  const { values, mark, bind } = placeholders(dialect, options.firstPlaceholder);
  const like = dialect === 'postgres' ? ' ILIKE ' : ' LIKE ';
  const columns = new Map(spec.columns.map((c) => [c.id, c] as const));
  const where: string[] = [];

  if (spec.search !== null && state.search !== '') {
    const pattern = '%' + escapeLike(state.search) + '%';
    const any: string[] = [];
    for (const c of spec.columns) {
      if (!c.searchable) continue;
      const at = mark();
      values.push(pattern);
      any.push(columnSql(c, dialect) + like + at + " ESCAPE '!'");
    }
    where.push(any.length === 1 ? any[0] : '(' + any.join(' OR ') + ')');
  }

  for (const filter of spec.filters) {
    const wanted = state.filters[filter.name];
    if (wanted === undefined) continue;
    const column = columns.get(filter.column)!;
    const col = columnSql(column, dialect);
    switch (filter.op) {
      case 'eq':
        where.push(col + ' = ' + bind(column.kind, wanted as string));
        break;
      case 'in': {
        const list = wanted as string[];
        if (list.length === 0) continue;
        where.push(col + ' IN (' + list.map((v) => bind(column.kind, v)).join(', ') + ')');
        break;
      }
      case 'gt':
      case 'gte':
      case 'lt':
      case 'lte':
        where.push(col + ' ' + COMPARE[filter.op] + ' ' + bind(column.kind, wanted as string));
        break;
      case 'contains':
      case 'starts': {
        const at = mark();
        values.push((filter.op === 'contains' ? '%' : '') + escapeLike(wanted as string) + '%');
        where.push(col + like + at + " ESCAPE '!'");
        break;
      }
    }
  }

  const order: string[] = [];
  for (const item of fullSort(spec, state.sort)) {
    const column = columns.get(item.column)!;
    const col = columnSql(column, dialect);
    const dir = item.desc ? ' DESC' : ' ASC';
    if (item.column === spec.rowId) order.push(col + dir);
    else if (column.kind === 'text') {
      order.push('(' + col + ' IS NULL OR ' + col + " = '')");
      if (column.sortBy) order.push(rank(col, column.allowed!, item.desc, dialect));
      order.push(col + dir);
    }
    else if (dialect === 'postgres') order.push(col + dir + ' NULLS LAST');
    else order.push('(' + col + ' IS NULL)', col + dir);
  }

  const limit = state.perPage;
  const offset = (state.page - 1) * state.perPage;
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) || offset < 0) throw new TypeError('the query holds a page that readQuery() would not give');
  return { where: where.join(' AND '), values, orderBy: order.join(', '), limit, offset };
}

/** The answer for the browser, response format v1. Values are put in the form the core reads: decimals as text, dates as YYYY-MM-DD. */
export function respond<Row extends Record<string, unknown>>(query: ServerQuery, rows: readonly Row[], total: number | bigint | string): ServerResponse<Row> & { v: 1 } {
  const spec = query.table;
  const count = Number(total);
  if (!Number.isSafeInteger(count) || count < 0) throw new TypeError('total must be a whole number of rows from 0');
  if (!Array.isArray(rows)) throw new TypeError('rows must be a list');
  const kinds = new Map(spec.columns.map((c) => [c.id, c.kind] as const));
  return {
    v: 1,
    rows: rows.map((row) => {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(row)) {
        const kind = kinds.get(key);
        out[key] = kind === undefined ? row[key] : cellValue(kind, row[key]);
      }
      return out as Row;
    }),
    total: count,
    page: query.state.page,
    perPage: query.state.perPage,
    ignored: query.problems.map((p) => ({ param: p.param, code: p.code, reason: p.reason })),
  };
}

/** The page numbers for a pager the server prints itself, the same window the web table shows. */
export function pagination(query: ServerQuery, total: number | bigint | string): Pagination {
  const count = Number(total);
  if (!Number.isSafeInteger(count) || count < 0) throw new TypeError('total must be a whole number of rows from 0');
  const perPage = query.state.perPage;
  const pages = pageCount(count, perPage);
  const page = Math.min(query.state.page, pages);
  const from = count === 0 ? 0 : (page - 1) * perPage + 1;
  const to = count === 0 ? 0 : Math.min(count, page * perPage);
  return { page, pages, perPage, total: count, from, to, window: pageWindow(page, pages) };
}

/**
 * The attributes that let the web table's enhance() take over a table this page printed while the server keeps the paging:
 * where the JSON is (src), how many rows match, and the printed page's query (moved to the last page past the end, as
 * pagination() does). Escaped for HTML, ready to print inside the <table> tag.
 */
export function enhanceAttributes(query: ServerQuery, total: number | bigint | string, src: string): string {
  const pager = pagination(query, total);
  const printed = writeQuery(query.table, { ...query.state, page: pager.page });
  return 'data-pg-src="' + escapeHtml(src) + '" data-pg-total="' + pager.total + '" data-pg-query="' + escapeHtml(printed) + '"';
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#039;'));
}

// ---------------------------------------------------------------------------------------------------------------- helpers

const COMPARE = { gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;

function dialectOf(value: unknown): Dialect {
  if (value === 'mysql' || value === 'sqlite' || value === 'postgres') return value;
  if (value === 'postgresql' || value === 'pgsql') return 'postgres';
  throw new TypeError("dialect must be 'mysql', 'postgres' or 'sqlite'");
}

/** The values bound so far, and the placeholders that stand for them: ? or, for PostgreSQL, $1 and so on. */
function placeholders(dialect: Dialect, first = 1) {
  if (!Number.isInteger(first) || first < 1) throw new TypeError('firstPlaceholder must be a whole number from 1');
  const values: unknown[] = [];
  const mark = (): string => (dialect === 'postgres' ? '$' + (first + values.length) : '?');
  return {
    values,
    mark,
    null(): string {
      const at = mark();
      values.push(null);
      return at;
    },
    bind(kind: Kind, value: string): string {
      const at = mark();
      values.push(bound(kind, value, dialect));
      return cast(kind, at, dialect);
    },
  };
}

/** The column's name in the database, quoted for the dialect. Names were checked by defineTable(), so quoting cannot be broken out of. */
function columnSql(column: DefinedTable['columns'][number], dialect: Dialect): string {
  const name = column.dbColumn ?? column.id;
  const q = dialect === 'mysql' ? '`' : '"';
  return name
    .split('.')
    .map((part) => q + part + q)
    .join('.');
}

/** A placeholder with a cast where the database would otherwise compare a text value as a float or a string. */
function cast(kind: Kind, at: string, dialect: Dialect): string {
  if (dialect === 'mysql') {
    // MySQL compares a string with a number as two floats, which loses digits past about 15.
    if (kind === 'int') return 'CAST(' + at + ' AS SIGNED)';
    if (kind === 'decimal') return 'CAST(' + at + ' AS DECIMAL(24,6))';
    return at;
  }
  if (dialect === 'sqlite') {
    if (kind === 'int') return 'CAST(' + at + ' AS INTEGER)';
    if (kind === 'decimal') return 'CAST(' + at + ' AS NUMERIC)';
    return at;
  }
  // PostgreSQL works out a placeholder's type from the column beside it, which turns an 18-digit whole number into an error on
  // an INTEGER column; as BIGINT and NUMERIC it simply matches nothing.
  if (kind === 'int') return 'CAST(' + at + ' AS BIGINT)';
  if (kind === 'decimal') return 'CAST(' + at + ' AS NUMERIC)';
  return at;
}

/** The bound value: text as it is, numbers as exact text, yes/no as 1 and 0 (MySQL, SQLite) or true and false (PostgreSQL). */
function bound(kind: Kind, value: string, dialect: Dialect): unknown {
  if (kind === 'bool') {
    const yes = value === 'true';
    return dialect === 'postgres' ? yes : yes ? 1 : 0;
  }
  return value;
}

/** %, _ and ! are plain signs: each gets a ! in front, for ESCAPE '!'. */
export function escapeLike(text: string): string {
  return text.replace(/[!%_]/g, (c) => '!' + c);
}

function fullSort(spec: DefinedTable, sort: readonly SortItem[] | null): SortItem[] {
  const chosen = (sort ?? spec.sort.default).map((s) => ({ column: s.column, desc: s.desc }));
  if (!chosen.some((s) => s.column === spec.rowId)) chosen.push({ column: spec.rowId, desc: false });
  return chosen;
}

const INT_TEXT = /^-?[0-9]+$/;

function cellValue(kind: Kind, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  switch (kind) {
    case 'int':
      if (typeof value === 'bigint') return Number.isSafeInteger(Number(value)) ? Number(value) : String(value);
      if (typeof value === 'string' && INT_TEXT.test(value.trim()) && Number.isSafeInteger(Number(value))) return Number(value);
      return value;
    case 'decimal':
      if (typeof value === 'number') return Number.isFinite(value) ? plainNumber(value) : null;
      if (typeof value === 'bigint') return String(value);
      return typeof value === 'string' ? value : String(value);
    case 'bool':
      if (typeof value === 'boolean') return value;
      if (value === 1 || value === 0 || typeof value === 'bigint') return Number(value) === 1;
      if (typeof value === 'string') {
        const word = value.trim().toLowerCase();
        if (word === '1' || word === 't' || word === 'true' || word === 'yes' || word === 'on') return true;
        if (word === '0' || word === 'f' || word === 'false' || word === 'no' || word === 'off') return false;
      }
      return value;
    case 'date':
      if (value instanceof Date && !isNaN(value.getTime())) {
        // Drivers build a DATE as midnight on this computer's clock, so it is read back on the same clock.
        return String(value.getFullYear()).padStart(4, '0') + '-' + String(value.getMonth() + 1).padStart(2, '0') + '-' + String(value.getDate()).padStart(2, '0');
      }
      if (typeof value === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(value)) return value.slice(0, 10);
      return value;
    default:
      return value;
  }
}

/** A number as plain text with no exponent (1e-7 is 0.0000001). */
function plainNumber(n: number): string {
  const text = String(n);
  if (text.indexOf('e') < 0) return text;
  return n.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20, maximumSignificantDigits: 17 });
}

/** The place of a value in the definition's list; values that are not in it come after it, in both directions. */
function rank(col: string, allowed: readonly string[], desc: boolean, dialect: Dialect): string {
  const list = desc ? allowed.slice().reverse() : allowed;
  return 'CASE ' + col + list.map((value, i) => ' WHEN ' + literal(value, dialect) + ' THEN ' + i).join('') + ' ELSE ' + list.length + ' END';
}

/**
 * A text of the definition as SQL. It is no placeholder, since `orderBy` has no values of its own. A sign that could end the text,
 * that a database reads in its own way (a backslash) or that a driver takes for a placeholder (? and :) is never written as it is.
 */
function literal(value: string, dialect: Dialect): string {
  const risky = /[\x00-\x1f\x7f'"\\?:$@%]/;
  if (dialect === 'mysql') {
    if (/^[\x20-\x7e]*$/.test(value) && !risky.test(value)) return "'" + value + "'";
    return '_utf8mb4 0x' + Array.from(new TextEncoder().encode(value), (b) => (b < 16 ? '0' : '') + b.toString(16)).join('');
  }
  if (!risky.test(value)) return "'" + value + "'";
  const signs = Array.from(value);
  if (dialect === 'sqlite') return '(' + signs.map((c) => (risky.test(c) ? 'char(' + c.charCodeAt(0) + ')' : "'" + c + "'")).join(' || ') + ')';
  return "E'" + signs.map((c) => (risky.test(c) ? '\\u00' + (c.charCodeAt(0) < 16 ? '0' : '') + c.charCodeAt(0).toString(16) : c)).join('') + "'";
}
