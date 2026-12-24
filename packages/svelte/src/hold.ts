// SPDX-License-Identifier: MIT
// A core table whose rows can be swapped, shared by the store and the action.

import { createTable } from '@plaidgrid/core';
import type { DefinedTable, PagingMode, QueryInput, RemoteSource, ServerResponse, Source, Table, TableOptions, TableSpec } from '@plaidgrid/core';

export interface PlaidTableOptions<Row> {
  /** The table definition, or what defineTable() made of it. */
  spec: DefinedTable | TableSpec;
  /** The rows, all in the page. */
  rows?: readonly Row[];
  /** Asks a server for one page, with the query in format v1. During a server render it is not called. */
  load?: RemoteSource<Row>['load'];
  /** localRows(rows) or remoteRows({ load }) of the core, instead of rows or load. */
  source?: Source<Row>;
  answer?: ServerResponse<Row>;
  locale?: string;
  read?: Partial<Record<string, (row: Row) => unknown>>;
  memoryLimit?: number;
  paging?: PagingMode;
  /** The state the table starts with, as toQuery() wrote it. */
  query?: QueryInput;
  /** Stores a change to an editable column. Server rows need it to be edited. */
  save?: TableOptions<Row>['save'];
}

export interface Held<Row> {
  table: Table<Row>;
  /** New rows: shown at once, with the search, sort, page and selection kept. */
  setRows(rows: readonly Row[]): void;
}

export function hold<Row>(options: PlaidTableOptions<Row>): Held<Row> {
  let rows = options.rows;
  if (rows === undefined && options.load === undefined && options.source === undefined) throw new TypeError('A table needs rows, load or source');
  const onServer = typeof (globalThis as { window?: unknown }).window === 'undefined';
  const source: Source<Row> =
    options.source ??
    (rows !== undefined
      ? {
          kind: 'local',
          get rows() {
            return rows!;
          },
        }
      : // a server render asks for nothing: the browser does, once the page is there
        { kind: 'remote', load: onServer ? () => new Promise<ServerResponse<Row>>(() => {}) : options.load! });
  const table = createTable<Row>({
    spec: options.spec,
    source,
    locale: options.locale,
    read: options.read,
    memoryLimit: options.memoryLimit,
    paging: options.paging,
    query: options.query,
    answer: options.answer,
    save: options.save,
  });
  return {
    table,
    setRows(next) {
      // a new array of the same rows is no news
      if (rows === undefined || next === rows || (next.length === rows.length && next.every((r, i) => r === rows![i]))) return;
      rows = next;
      table.refresh();
    },
  };
}
