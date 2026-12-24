// SPDX-License-Identifier: MIT
// The core table as React state: usePlaidTable() for markup of your own, useTableView() to read a table anywhere.

'use client';

import { useState, useSyncExternalStore } from 'react';
import { createTable } from '@plaidgrid/core';
import type { DefinedTable, PagingMode, QueryInput, RemoteSource, ServerResponse, Source, Table, TableOptions, TableSpec, View } from '@plaidgrid/core';
import { contentOf, following, useBrowserLayoutEffect, useLatest } from './latest.ts';

interface Common<Row> {
  /** The table definition, or what defineTable() made of it. */
  spec: DefinedTable | TableSpec;
  /** For dates, numbers and the order of text. Default: the browser's. */
  locale?: string;
  /** How to read a column's value when it is not row[column id]. */
  read?: Partial<Record<string, (row: Row) => unknown>>;
  /** The most rows to hold in the page before the view warns. Default 20,000. */
  memoryLimit?: number;
  /** The paging the table starts with. <PlaidTable> sets it by its layout. */
  paging?: PagingMode;
  /** The state the table starts with, as toQuery() wrote it. */
  query?: QueryInput;
  /** Stores a change to an editable column; the newest render's function is called. Server rows need it to be edited. */
  save?: TableOptions<Row>['save'];
}

/** Where the rows come from: an array, or a function that asks a server for one page. */
type Rows<Row> =
  | { /** The rows, all in the page. A new array shows the new rows and keeps the search, filters, sort, page and selection. */ rows: readonly Row[]; load?: undefined; source?: undefined; answer?: undefined }
  | {
      /** Asks a server for one page, with the query in format v1. It is not called while rendering, nor on a server. */
      load: RemoteSource<Row>['load'];
      rows?: undefined;
      source?: undefined;
      /** The answer for the first page when the server already sent it, so nothing is asked for it. */
      answer?: ServerResponse<Row>;
    }
  | { /** localRows(rows) or remoteRows({ load }) of the core. */ source: Source<Row>; rows?: undefined; load?: undefined; answer?: ServerResponse<Row> };

export type PlaidTableOptions<Row> = Common<Row> & Rows<Row>;

const rowsOf = <Row>(o: PlaidTableOptions<Row>): readonly Row[] | null => o.rows ?? (o.source?.kind === 'local' ? o.source.rows : null);
const loadOf = <Row>(o: PlaidTableOptions<Row>): RemoteSource<Row>['load'] | null => o.load ?? (o.source?.kind === 'remote' ? o.source.load : null);

const stopped = (): Error => Object.assign(new Error('The table left the page'), { name: 'AbortError' });

interface Held<Row> {
  key: string;
  table: Table<Row>;
  setRows(rows: readonly Row[]): void;
  /** The component is on the page: loads may start, and one that was stopped starts again. Gives the way back. */
  enter(): () => void;
}

function hold<Row>(key: string, options: PlaidTableOptions<Row>, now: () => PlaidTableOptions<Row>, from?: Table<Row>): Held<Row> {
  let rows = rowsOf(options);
  let here = false;
  let cut = false;
  let leaving: ReturnType<typeof setTimeout> | undefined;
  let waiting: (() => void)[] = [];
  const running = new Set<AbortController>();

  // The table asks for its first page as soon as it is made, which is while React renders. Rendering must have no effect outside:
  // React may do it twice or throw it away, and a server does it too. So the question waits until the component is on the page.
  async function load(query: string, signal: AbortSignal | undefined): Promise<ServerResponse<Row>> {
    if (!here) await new Promise<void>((go) => waiting.push(go));
    if (signal?.aborted) throw stopped();
    const own = new AbortController();
    const stop = (): void => own.abort();
    signal?.addEventListener('abort', stop);
    running.add(own);
    try {
      return await loadOf(now())!(query, own.signal);
    } finally {
      running.delete(own);
      signal?.removeEventListener('abort', stop);
    }
  }

  const table = createTable<Row>({
    spec: options.spec,
    source: rows ? { kind: 'local', get rows() { return rows!; } } : { kind: 'remote', load },
    locale: options.locale,
    read: following(options.read, () => now().read),
    memoryLimit: options.memoryLimit,
    save: options.save ? (change) => now().save?.(change) : undefined,
    ...(from ? {} : { paging: options.paging, query: options.query, answer: options.answer }),
  });
  if (from) {
    table.setState(from.getState());
    const picked = from.getSelection();
    if (picked.allMatching) table.selectAllMatching();
    if (picked.allMatching ? picked.except.length : picked.ids.length) table[picked.allMatching ? 'unselect' : 'select'](picked.allMatching ? picked.except : picked.ids);
  }

  return {
    key,
    table,
    setRows(next) {
      // rows={list.filter(...)} is a new array on every render; it is news only when a row in it is.
      if (!rows || next === rows || (next.length === rows.length && next.every((r, i) => r === rows![i]))) return;
      rows = next;
      table.refresh();
    },
    enter() {
      here = true;
      if (leaving !== undefined) clearTimeout(leaving);
      const go = waiting;
      waiting = [];
      for (const fn of go) fn();
      if (cut) {
        cut = false;
        table.refresh();
      }
      return () => {
        here = false;
        // StrictMode takes a component away and puts it back at once; only one that stays away stops its request.
        leaving = setTimeout(() => {
          cut = running.size > 0;
          for (const c of running) c.abort(stopped());
        }, 0);
      };
    },
  };
}

/** A core table that lasts as long as the component. A new definition or locale makes a new one, with the state kept. */
export function useTable<Row>(options: PlaidTableOptions<Row>): Table<Row> {
  const local = rowsOf(options);
  if (!local && !loadOf(options)) throw new TypeError('A table needs rows, load or source');
  const latest = useLatest(options);
  const key = contentOf([contentOf(options.spec), options.locale, options.read, options.memoryLimit, local ? 'local' : 'remote', options.save !== undefined]);
  const [first, setHeld] = useState(() => hold(key, options, () => latest.current));
  let held = first;
  if (held.key !== key) {
    held = hold(key, options, () => latest.current, first.table);
    setHeld(held);
  }
  useBrowserLayoutEffect(() => {
    if (local) held.setRows(local);
  });
  useBrowserLayoutEffect(() => held.enter(), [held]);
  return held.table;
}

/** Everything the table shows now: rows, headers, pages, selection, status. The component is drawn again when it changes. */
export function useTableView<Row>(table: Table<Row>): View<Row> {
  return useSyncExternalStore(table.subscribe, table.view, table.view);
}

/** A table without any markup: you draw the view, the core searches, sorts, filters and pages. */
export function usePlaidTable<Row>(options: PlaidTableOptions<Row>): { table: Table<Row>; view: View<Row> } {
  const table = useTable(options);
  return { table, view: useTableView(table) };
}
