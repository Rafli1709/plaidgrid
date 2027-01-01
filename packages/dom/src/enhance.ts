// SPDX-License-Identifier: MIT
// enhance(): upgrades a <table> that a server page already printed. The rows are read from its <tbody>. When the page holds all
// the rows, the table gets sorting, search, filters and paging in the page. When the server paged it (one page printed, the
// rest behind the pager's links), every later change asks the server for JSON instead, starting from the printed page without
// asking for it again. With JavaScript off, or before the script runs, the printed table and its links still work.

import { createTable, defineTable, isDefined, localRows, pageCount, readQuery, remoteRows, writeQuery } from '@plaidgrid/core';
import type { CellView, DefinedTable, RemoteSource, ServerResponse, Table, TableOptions, TableSpec } from '@plaidgrid/core';
import { jsonLoad } from './fetch.ts';
import { mount, pagePath } from './mount.ts';
import type { Mounted, MountOptions } from './mount.ts';

export type PrintedRow = Record<string, unknown>;

/** A printed table the server paged. Each field can also come from an attribute of the <table>; an option wins. */
export interface PrintedServer {
  /** Where the server answers in JSON (response format v1): the query is added after a ?. Attribute: data-pg-src. */
  url?: string;
  /** Asks the server yourself instead (extra headers, another client). Gets the query text without a leading ?. */
  load?: RemoteSource<PrintedRow>['load'];
  /** How many rows match the printed query on the server. Without it, the printed page is asked for once. Attribute: data-pg-total. */
  total?: number;
  /** The printed page's query, as the adapter wrote it (`$query->toQuery()`). Defaults to the page's own address.
   *  Attribute: data-pg-query. */
  query?: string;
}

export interface EnhanceOptions extends Omit<MountOptions<PrintedRow>, 'caption'> {
  spec: DefinedTable | TableSpec;
  /** Defaults to the printed <caption>. */
  caption?: string;
  /** The core table's locale, for text order and formats. */
  locale?: string;
  /** The server pages the table. On by itself when the <table> has data-pg-src. */
  server?: PrintedServer;
  /** Stores a change to an editable column, as createTable's save does. Needed to edit a table the server pages. */
  save?: TableOptions<PrintedRow>['save'];
  /** More printed parts the web table takes the place of, such as the printed pager or search form. They are hidden while
   *  enhanced and come back on destroy(). Elements with data-pg-for="<the table's id>" are found by themselves. */
  replaces?: Element[];
}

const BOOL: Record<string, boolean> = { '1': true, true: true, yes: true, on: true, '0': false, false: false, no: false, off: false };

/**
 * Each <th> in the head names its column with data-pg-col; each body <tr> carries data-pg-id. A cell's value is its
 * data-pg-value when given (a raw number or YYYY-MM-DD date beside formatted text), else its text. With rows in the page, the
 * printed cell's own content (links, badges) is kept on screen; with server paging, later pages come as JSON, so every cell is
 * drawn from its value (and `render`) to look the same on every page. Returns the mounted table; the printed table is hidden,
 * not removed, and only once the web table is drawn.
 */
export function enhance(printed: HTMLTableElement, options: EnhanceOptions): Mounted<PrintedRow> {
  if (!printed || printed.tagName !== 'TABLE') throw new TypeError('enhance needs a <table> element');
  const spec = isDefined(options.spec) ? options.spec : defineTable(options.spec);
  const doc = printed.ownerDocument;
  const win = doc.defaultView;
  const kinds: Record<string, string> = {};
  for (const c of spec.columns) kinds[c.id] = c.kind;

  const heads = Array.from(printed.querySelectorAll('thead tr:last-child > th, thead tr:last-child > td'));
  const at: (string | null)[] = heads.map((th) => th.getAttribute('data-pg-col'));
  for (const id of at) if (id !== null && !Object.prototype.hasOwnProperty.call(kinds, id)) throw new Error('enhance: data-pg-col="' + id + '" is not a column of the definition');

  const rows: PrintedRow[] = [];
  const content = new Map<string, Map<string, Node[]>>();
  for (const tr of Array.from(printed.querySelectorAll('tbody > tr'))) {
    const rowId = tr.getAttribute('data-pg-id');
    if (rowId === null) continue;
    const row: PrintedRow = {};
    const nodes = new Map<string, Node[]>();
    Array.from(tr.children).forEach((cell, i) => {
      const id = at[i];
      if (!id) return;
      const raw = cell.getAttribute('data-pg-value') ?? (cell.textContent ?? '').trim();
      row[id] = raw === '' ? null : kinds[id] === 'bool' ? (BOOL[raw.toLowerCase()] ?? raw) : raw;
      nodes.set(id, Array.from(cell.childNodes).map((n) => n.cloneNode(true)));
    });
    if (row[spec.rowId] === undefined || row[spec.rowId] === null) row[spec.rowId] = rowId;
    rows.push(row);
    content.set(String(row[spec.rowId]), nodes);
  }

  const server = serverOf(printed, options.server);
  let table: Table<PrintedRow>;
  const render: MountOptions<PrintedRow>['render'] = {};
  let fallbackLink = options.fallbackLink;
  if (server) {
    const state = readQuery(spec, server.query ?? (win ? win.location.search : '')).state;
    // a page past the end was printed as the last page, as the adapter's pagination() does
    if (server.total !== undefined) state.page = Math.min(state.page, Math.max(1, pageCount(server.total, state.perPage)));
    const query = writeQuery(spec, state);
    const answer: ServerResponse<PrintedRow> | undefined =
      server.total === undefined ? undefined : { rows, total: server.total, page: state.page, perPage: state.perPage };
    table = createTable({ spec, source: remoteRows({ load: server.load }), locale: options.locale, query, answer, save: options.save });
    // with syncUrl the address wins at mount: give it the printed page's query first, so nothing is asked again for it
    if (options.syncUrl && win && answer) alignAddress(win, spec, query);
    // a failed load can still reach the same view as the page the server prints
    if (fallbackLink === undefined) fallbackLink = true;
  } else {
    table = createTable({ spec, source: localRows(rows), locale: options.locale, save: options.save });
    const printedValue = new Map(rows.map((row) => [String(row[spec.rowId]), row]));
    // a printed cell keeps its own markup until its value is changed; a column the project renders itself goes through its
    // function
    for (const id of at) {
      if (!id) continue;
      const column = id;
      render[column] = (cell: CellView, row: PrintedRow) => {
        const key = String(row[spec.rowId]);
        const kept = printedValue.get(key)?.[column] === cell.value ? content.get(key)?.get(column) : undefined;
        const frag = doc.createDocumentFragment();
        if (kept) for (const n of kept) frag.append(n.cloneNode(true));
        else frag.append(cell.text);
        return frag;
      };
    }
  }
  Object.assign(render, options.render ?? {});

  const replaced: Element[] = [...(options.replaces ?? [])];
  if (printed.id) for (const el of Array.from(doc.querySelectorAll('[data-pg-for]'))) if (el.getAttribute('data-pg-for') === printed.id && replaced.indexOf(el) < 0) replaced.push(el);

  const host = doc.createElement('div');
  printed.before(host);
  const caption = options.caption ?? (printed.caption ? (printed.caption.textContent ?? '').trim() : '');
  let mounted: Mounted<PrintedRow>;
  try {
    mounted = mount(host, table, { ...options, caption, render, fallbackLink });
  } catch (e) {
    // the printed table stays as it was, so the page still works
    host.remove();
    table.destroy();
    throw e;
  }
  // hidden, and display: none inline as well, since a page's own CSS (display: flex on a form) beats the hidden attribute
  const before = new Map<HTMLElement, { hidden: HTMLElement['hidden']; display: string; priority: string }>();
  for (const el of [printed, ...replaced] as HTMLElement[]) {
    before.set(el, { hidden: el.hidden, display: el.style.getPropertyValue('display'), priority: el.style.getPropertyPriority('display') });
    el.hidden = true;
    el.style.setProperty('display', 'none', 'important');
  }
  return {
    table,
    element: host,
    layout: mounted.layout,
    redraw: mounted.redraw,
    destroy() {
      mounted.destroy();
      table.destroy();
      host.remove();
      for (const [el, was] of before) {
        el.hidden = was.hidden;
        if (was.display === '') el.style.removeProperty('display');
        else el.style.setProperty('display', was.display, was.priority);
      }
    },
  };
}

/** Puts the printed page's query in the address in its normal form, other parameters kept, without a new history entry. */
function alignAddress(win: Window, spec: DefinedTable, query: string): void {
  const own = new Set<string>(['sort', 'page', 'per_page', ...spec.filters.map((f) => f.name)]);
  if (spec.search) own.add(spec.search.name);
  const now = new URLSearchParams(win.location.search);
  const mine = new URLSearchParams();
  const rest = new URLSearchParams();
  now.forEach((v, k) => (own.has(k) ? mine : rest).append(k, v));
  if (writeQuery(spec, readQuery(spec, mine).state) === query) return;
  const both = [rest.toString(), query].filter((x) => x !== '').join('&');
  try {
    win.history.replaceState(win.history.state, '', pagePath(win) + (both ? '?' + both : '') + win.location.hash);
  } catch {
    // a sandboxed frame can refuse; the table then asks for the address's own view once
  }
}

type Server = { load: RemoteSource<PrintedRow>['load']; total?: number; query?: string };

/** The server paging of a printed table, from the options and the table's data-pg-* attributes, or null for rows in the page. */
function serverOf(printed: HTMLTableElement, given: PrintedServer | undefined): Server | null {
  const src = printed.getAttribute('data-pg-src');
  if (given === undefined && src === null) return null;
  const url = given?.url ?? src ?? '';
  let load = given?.load;
  if (load === undefined) {
    if (url === '') throw new Error('enhance: server paging needs server.url, server.load or data-pg-src');
    load = jsonLoad<PrintedRow>(printed.ownerDocument.defaultView, url);
  }
  let total = given?.total;
  if (total === undefined) {
    const text = (printed.getAttribute('data-pg-total') ?? '').trim();
    if (/^\d+$/.test(text)) total = Number(text);
  }
  if (total !== undefined && !(Number.isInteger(total) && total >= 0)) throw new Error('enhance: server.total must be a whole number');
  const query = given?.query ?? printed.getAttribute('data-pg-query') ?? undefined;
  return { load, total, query };
}
