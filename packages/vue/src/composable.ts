// SPDX-License-Identifier: MIT
// usePlaidTable(): the core table for markup of your own, as Vue state. Rows may be an array, a ref or a getter; a change to a
// row, or a new array, shows in the table with the search, sort, page and selection kept.

import { getCurrentInstance, getCurrentScope, onMounted, onScopeDispose, shallowRef, toValue, watch } from 'vue';
import type { MaybeRefOrGetter, ShallowRef } from 'vue';
import { createTable } from '@plaidgrid/core';
import type { DefinedTable, PagingMode, QueryInput, RemoteSource, ServerResponse, Source, Table, TableOptions, TableSpec, View } from '@plaidgrid/core';

export interface PlaidTableOptions<Row> {
  /** The table definition, or what defineTable() made of it. */
  spec: DefinedTable | TableSpec;
  /** The rows, all in the page. */
  rows?: MaybeRefOrGetter<readonly Row[]>;
  /** Asks a server for one page, with the query in format v1. On a server render it is not called. */
  load?: RemoteSource<Row>['load'];
  /** localRows(rows) or remoteRows({ load }) of the core, instead of rows or load. */
  source?: Source<Row>;
  /** Server rows: the answer for the first page, when the server already sent it. */
  answer?: ServerResponse<Row>;
  /** For dates, numbers and the order of text. Default: the browser's. */
  locale?: string;
  read?: Partial<Record<string, (row: Row) => unknown>>;
  memoryLimit?: number;
  paging?: PagingMode;
  /** The state the table starts with, as toQuery() wrote it. */
  query?: QueryInput;
  /** Stores a change to an editable column. Server rows need it to be edited. */
  save?: TableOptions<Row>['save'];
  /** A table this one takes the place of: its search, sort, page, columns and selection are carried over. */
  from?: Table<Row>;
}

export interface PlaidTableState<Row> {
  table: Table<Row>;
  /** What the table shows now; a new object after each change. */
  view: Readonly<ShallowRef<View<Row>>>;
}

export function usePlaidTable<Row>(options: PlaidTableOptions<Row>): PlaidTableState<Row> {
  const { rows, load, from } = options;
  if (rows === undefined && load === undefined && options.source === undefined) throw new TypeError('A table needs rows, load or source');
  // Server rows are asked for once the component is on the page: a server render asks nothing.
  let ready = getCurrentInstance() === null;
  let waiting: (() => void)[] = [];
  if (!ready) {
    onMounted(() => {
      ready = true;
      for (const go of waiting.splice(0)) go();
    });
  }
  const gated =
    load &&
    (async (query: string, signal?: AbortSignal) => {
      if (!ready) await new Promise<void>((go) => waiting.push(go));
      if (signal?.aborted) throw Object.assign(new Error('The request was stopped'), { name: 'AbortError' });
      return load(query, signal);
    });
  const source: Source<Row> =
    options.source ??
    (rows !== undefined
      ? {
          kind: 'local',
          get rows() {
            return toValue(rows);
          },
        }
      : { kind: 'remote', load: gated! });
  const table = createTable<Row>({
    spec: options.spec,
    source,
    locale: options.locale,
    read: options.read,
    memoryLimit: options.memoryLimit,
    save: options.save,
    ...(from ? {} : { paging: options.paging, query: options.query, answer: options.answer }),
  });
  if (from) {
    table.setState(from.getState());
    const picked = from.getSelection();
    if (picked.allMatching) table.selectAllMatching();
    const ids = picked.allMatching ? picked.except : picked.ids;
    if (ids.length > 0) table[picked.allMatching ? 'unselect' : 'select'](ids);
  }
  const view = shallowRef(table.view()) as ShallowRef<View<Row>>;
  const stop = table.subscribe((next) => (view.value = next));
  // a new array, a row added or removed, or a value changed inside a row
  if (rows !== undefined) watch(() => toValue(rows), () => table.refresh(), { deep: true });
  if (getCurrentScope()) {
    onScopeDispose(() => {
      stop();
      table.destroy();
    });
  }
  return { table, view };
}
