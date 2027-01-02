// SPDX-License-Identifier: MIT
// Matching and ordering rows in memory, by the same rules the server adapters turn into SQL.

import type { DefinedColumn, DefinedTable, QueryState, SortItem } from './types.ts';
import { fold } from './text.ts';
import { boolValue, compareDecimal, dateText, numberText } from './values.ts';

export type Reader<Row> = (row: Row, column: string) => unknown;

export function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/** A row's value in the form its kind compares by: text, a decimal text in normal form, YYYY-MM-DD, or a boolean. */
export function comparable(column: DefinedColumn, value: unknown): string | boolean | null {
  if (isEmpty(value)) return null;
  switch (column.kind) {
    case 'int':
    case 'decimal':
      return numberText(value);
    case 'date':
      return dateText(value);
    case 'bool':
      return boolValue(value);
    default:
      return typeof value === 'string' ? value : String(value);
  }
}

function same(kind: string, a: string | boolean, b: string): boolean {
  if (kind === 'int' || kind === 'decimal') return compareDecimal(a as string, b) === 0;
  if (kind === 'bool') return a === (b === 'true');
  return a === b;
}

function order(kind: string, a: string | boolean, b: string): number {
  if (kind === 'int' || kind === 'decimal') return compareDecimal(a as string, b);
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A test for one row, made once per query so the folded search text is worked out only once. */
export function matcher<Row>(spec: DefinedTable, state: QueryState, read: Reader<Row>): (row: Row) => boolean {
  const columns: Record<string, DefinedColumn> = {};
  for (const c of spec.columns) columns[c.id] = c;
  const searchable = spec.columns.filter((c) => c.searchable);
  const needle = state.search === '' ? '' : fold(state.search);
  const tests: ((row: Row) => boolean)[] = [];
  if (needle !== '') {
    tests.push((row) => {
      for (const c of searchable) {
        const v = read(row, c.id);
        if (!isEmpty(v) && fold(String(v)).indexOf(needle) >= 0) return true;
      }
      return false;
    });
  }
  for (const filter of spec.filters) {
    const wanted = state.filters[filter.name];
    if (wanted === undefined) continue;
    const column = columns[filter.column];
    const kind = column.kind;
    const value = (row: Row) => comparable(column, read(row, column.id));
    switch (filter.op) {
      case 'eq':
        tests.push((row) => {
          const v = value(row);
          return v !== null && same(kind, v, wanted as string);
        });
        break;
      case 'in': {
        const list = wanted as string[];
        tests.push((row) => {
          const v = value(row);
          return v !== null && list.some((w) => same(kind, v, w));
        });
        break;
      }
      case 'gt':
      case 'gte':
      case 'lt':
      case 'lte': {
        const op = filter.op;
        tests.push((row) => {
          const v = value(row);
          if (v === null) return false;
          const c = order(kind, v, wanted as string);
          return op === 'gt' ? c > 0 : op === 'gte' ? c >= 0 : op === 'lt' ? c < 0 : c <= 0;
        });
        break;
      }
      case 'contains':
      case 'starts': {
        const part = fold(wanted as string);
        const starts = filter.op === 'starts';
        tests.push((row) => {
          const v = value(row);
          if (v === null) return false;
          const at = fold(v as string).indexOf(part);
          return starts ? at === 0 : at >= 0;
        });
        break;
      }
    }
  }
  return (row) => {
    for (const t of tests) if (!t(row)) return false;
    return true;
  };
}

/** The sort that is used: the chosen one or the default, then the row id as the tie-breaker. */
export function fullSort(spec: DefinedTable, sort: readonly SortItem[] | null): SortItem[] {
  const chosen = (sort ?? spec.sort.default).map((s) => ({ column: s.column, desc: s.desc }));
  if (!chosen.some((s) => s.column === spec.rowId)) chosen.push({ column: spec.rowId, desc: false });
  return chosen;
}

export type TextCompare = (a: string, b: string) => number;

/** A comparator for Array.prototype.sort (stable): empty values last in both directions. */
export function comparator<Row>(spec: DefinedTable, sort: readonly SortItem[], read: Reader<Row>, compareText: TextCompare): (a: Row, b: Row) => number {
  const parts = sort.map((s) => {
    const column = spec.columns.find((c) => c.id === s.column)!;
    return { column, desc: s.desc };
  });
  return (a, b) => {
    for (const { column, desc } of parts) {
      const x = comparable(column, read(a, column.id));
      const y = comparable(column, read(b, column.id));
      if (x === null && y === null) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      let c = 0;
      if (column.sortBy) {
        const i = column.allowed!.indexOf(x as string);
        const j = column.allowed!.indexOf(y as string);
        // values that are not in the list come after it in both directions, by their letters
        if (i !== j && (i < 0 || j < 0)) return i < 0 ? 1 : -1;
        c = i - j;
      }
      if (c !== 0) return desc ? -c : c;
      if (column.kind === 'text') c = compareText(x as string, y as string);
      else if (column.kind === 'bool') c = x === y ? 0 : x ? 1 : -1;
      else c = order(column.kind, x, y as string);
      if (c !== 0) return desc ? -c : c;
    }
    return 0;
  };
}

/** Text order: Intl.Collator with numeric order and base sensitivity (Item 2 before Item 10, é like e), or a plain fallback. */
export function textCompare(locale: string | undefined): TextCompare {
  if (typeof Intl !== 'undefined' && typeof Intl.Collator === 'function') {
    const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
    return (a, b) => collator.compare(a, b);
  }
  return (a, b) => {
    const x = fold(a);
    const y = fold(b);
    return x < y ? -1 : x > y ? 1 : 0;
  };
}
