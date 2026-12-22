// SPDX-License-Identifier: MIT
// enhance(): upgrades a <table> that a server page already printed. The rows are read from its <tbody>, and the table gets
// sorting, search, filters and paging in the page. With JavaScript off, the printed table and its links still work.

import { createTable, defineTable, isDefined, localRows } from '@plaidgrid/core';
import type { CellView, DefinedTable, Table, TableSpec } from '@plaidgrid/core';
import { mount } from './mount.ts';
import type { Mounted, MountOptions } from './mount.ts';

export type PrintedRow = Record<string, unknown>;

export interface EnhanceOptions extends Omit<MountOptions<PrintedRow>, 'caption'> {
  spec: DefinedTable | TableSpec;
  /** Defaults to the printed <caption>. */
  caption?: string;
  /** The core table's locale, for text order and formats. */
  locale?: string;
}

const BOOL: Record<string, boolean> = { '1': true, true: true, yes: true, on: true, '0': false, false: false, no: false, off: false };

/**
 * Each <th> in the head names its column with data-pg-col; each body <tr> carries data-pg-id. A cell's value is its
 * data-pg-value when given (a raw number or YYYY-MM-DD date beside formatted text), else its text. The printed cell's own
 * content (links, badges) is kept on screen. Returns the mounted table; the printed table is hidden, not removed.
 */
export function enhance(printed: HTMLTableElement, options: EnhanceOptions): Mounted<PrintedRow> {
  if (!printed || printed.tagName !== 'TABLE') throw new TypeError('enhance needs a <table> element');
  const spec = isDefined(options.spec) ? options.spec : defineTable(options.spec);
  const doc = printed.ownerDocument;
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

  const table: Table<PrintedRow> = createTable({ spec, source: localRows(rows), locale: options.locale });
  // a printed cell keeps its own markup; a column the project renders itself goes through its function
  const render: MountOptions<PrintedRow>['render'] = {};
  for (const id of at) {
    if (!id) continue;
    const column = id;
    render[column] = (cell: CellView, row: PrintedRow) => {
      const kept = content.get(String(row[spec.rowId]))?.get(column);
      const frag = doc.createDocumentFragment();
      if (kept) for (const n of kept) frag.append(n.cloneNode(true));
      else frag.append(cell.text);
      return frag;
    };
  }
  Object.assign(render, options.render ?? {});

  const host = doc.createElement('div');
  printed.before(host);
  printed.hidden = true;
  const caption = options.caption ?? (printed.caption ? (printed.caption.textContent ?? '').trim() : '');
  const mounted = mount(host, table, { ...options, caption, render });
  return {
    table,
    element: host,
    layout: mounted.layout,
    destroy() {
      mounted.destroy();
      table.destroy();
      host.remove();
      printed.hidden = false;
    },
  };
}
