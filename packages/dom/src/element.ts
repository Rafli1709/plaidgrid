// SPDX-License-Identifier: MIT
// <plaid-grid>: the web table as a custom element, for pages that write their table in HTML. Its settings are attributes, the
// definition and the rows are JSON in <script> children or properties set from script, and it sends events.
//
//   <plaid-grid caption="People" locale="en">
//     <script type="application/json" data-pg="definition">{ "v": 1, "rowId": "id", "columns": [ ... ] }</script>
//     <script type="application/json" data-pg="rows">[ ... ]</script>
//   </plaid-grid>

import { createTable, remoteRows } from '@plaidgrid/core';
import type { CellView, Change, DefinedTable, RemoteSource, RowView, Source, Table, TableOptions, TableSpec } from '@plaidgrid/core';
import { jsonLoad } from './fetch.ts';
import type { Messages } from './messages.ts';
import { mount } from './mount.ts';
import type { Mounted, MountOptions } from './mount.ts';

type Row = Record<string, unknown>;
/** What the <script data-pg> children hold. */
interface Written {
  definition?: unknown;
  rows?: unknown;
  labels?: unknown;
}

export interface PlaidGridElement extends HTMLElement {
  /** The table definition; wins over the data-pg="definition" script. */
  definition: TableSpec | DefinedTable | null;
  /** Rows held in the page; setting them again shows the new ones and keeps the search, sort, page and selection. */
  rows: Row[] | null;
  /** Server rows, from your own function; the src attribute does it for a JSON address. */
  load: RemoteSource<Row>['load'] | null;
  save: TableOptions<Row>['save'] | null;
  canEdit: ((row: Row, column: string) => boolean) | null;
  render: Partial<Record<string, (cell: CellView, row: Row) => Node | string>> | null;
  valueLabels: Record<string, Record<string, string>> | null;
  /** Your own words, laid over English; the messages attribute picks a built-in language. */
  messages: Partial<Messages> | null;
  /** The core table behind it, for select(), exportCsv() and the rest; null until drawn. */
  readonly table: Table<Row> | null;
  /** Builds the table again, after changes to a definition or settings made in place. */
  update(): void;
}

/** The properties a script may set before the element is defined; they are put back through the class's own setters. */
const SETTABLE = ['definition', 'rows', 'load', 'save', 'canEdit', 'render', 'valueLabels', 'messages'] as const;
const ATTRIBUTES = [
  'caption',
  'src',
  'locale',
  'messages',
  'selectable',
  'filters',
  'filter-live',
  'filter-keep-open',
  'filter-layout',
  'filter-select-all',
  'columns-menu',
  'card-below',
  'layout',
  'sync-url',
  'endless',
  'editing',
  'drag-columns',
  'open-rows',
  'page-sizes',
  'card-heading',
  'unstyled',
];

/**
 * Defines the element (by default as <plaid-grid>) and returns its class; a name already defined is left as it is. Importing
 * this file in a browser does it by itself.
 */
export function definePlaidGrid(win?: Window, name = 'plaid-grid'): CustomElementConstructor | undefined {
  const scope = (win ?? (globalThis as { window?: Window }).window) as (Window & typeof globalThis) | undefined;
  if (!scope || !scope.customElements) return undefined;
  const already = scope.customElements.get(name);
  if (already) return already;

  class PlaidGrid extends scope.HTMLElement {
    static observedAttributes = ATTRIBUTES;

    #definition: TableSpec | DefinedTable | null = null;
    #rows: Row[] | null = null;
    #load: RemoteSource<Row>['load'] | null = null;
    #save: TableOptions<Row>['save'] | null = null;
    #canEdit: ((row: Row, column: string) => boolean) | null = null;
    #render: PlaidGridElement['render'] = null;
    #valueLabels: Record<string, Record<string, string>> | null = null;
    #messages: Partial<Messages> | null = null;
    /** What the <script> children held, read before the first drawing clears them. */
    #written: Written | null = null;
    #table: Table<Row> | null = null;
    #mounted: Mounted<Row> | null = null;
    #stop: (() => void) | null = null;
    #waiting = false;

    connectedCallback(): void {
      for (const key of SETTABLE) {
        if (!Object.prototype.hasOwnProperty.call(this, key)) continue;
        const self = this as unknown as Record<string, unknown>;
        const value = self[key];
        delete self[key];
        self[key] = value;
      }
      this.#schedule();
    }

    disconnectedCallback(): void {
      // moving the element about the page disconnects and connects it again: it is only taken down if it stays out
      void Promise.resolve().then(() => {
        if (!this.isConnected) this.#down();
      });
    }

    attributeChangedCallback(): void {
      if (this.#mounted) this.#schedule();
    }

    get definition() {
      return this.#definition;
    }
    set definition(value) {
      this.#definition = value;
      this.#schedule();
    }
    get rows() {
      return this.#rows;
    }
    set rows(value) {
      this.#rows = value;
      // the same table goes on with the new rows; anything else needs a new one
      if (this.#table && !this.#load && !this.hasAttribute('src')) this.#table.refresh();
      else this.#schedule();
    }
    get load() {
      return this.#load;
    }
    set load(value) {
      this.#load = value;
      this.#schedule();
    }
    get save() {
      return this.#save;
    }
    set save(value) {
      this.#save = value;
      this.#schedule();
    }
    get canEdit() {
      return this.#canEdit;
    }
    set canEdit(value) {
      this.#canEdit = value;
      this.#schedule();
    }
    get render() {
      return this.#render;
    }
    set render(value) {
      this.#render = value;
      this.#schedule();
    }
    get valueLabels() {
      return this.#valueLabels;
    }
    set valueLabels(value) {
      this.#valueLabels = value;
      this.#schedule();
    }
    get messages() {
      return this.#messages;
    }
    set messages(value) {
      this.#messages = value;
      this.#schedule();
    }
    get table() {
      return this.#table;
    }

    update(): void {
      this.#schedule();
    }

    /** Draws after the current script, so several settings made together draw once. */
    #schedule(): void {
      if (this.#waiting || !this.isConnected) return;
      this.#waiting = true;
      void Promise.resolve().then(() => {
        this.#waiting = false;
        if (this.isConnected) this.#up();
      });
    }

    #read(): Written {
      if (this.#written) return this.#written;
      const out: Written = {};
      for (const child of Array.from(this.children)) {
        const part = child.getAttribute('data-pg');
        if (child.tagName !== 'SCRIPT' || (part !== 'definition' && part !== 'rows' && part !== 'labels')) continue;
        out[part] = JSON.parse(child.textContent ?? '');
      }
      return out;
    }

    #up(): void {
      const written = this.#read();
      const definition = this.#definition ?? (written.definition as TableSpec | undefined);
      if (!definition) {
        // the page may still be arriving: look again once it has
        if (scope!.document.readyState === 'loading') scope!.document.addEventListener('DOMContentLoaded', () => this.#schedule(), { once: true });
        return;
      }
      this.#written = written;
      const locale = this.getAttribute('locale') ?? undefined;
      const src = this.getAttribute('src');
      const load = this.#load ?? (src !== null && src !== '' ? jsonLoad<Row>(scope!, src) : null);
      if (this.#rows === null && written.rows !== undefined) this.#rows = written.rows as Row[];
      const element = this;
      const source: Source<Row> = load
        ? remoteRows<Row>({ load })
        : {
            kind: 'local',
            get rows() {
              return element.#rows ?? [];
            },
          };
      const table = createTable<Row>({ spec: definition, source, locale, save: this.#save ?? undefined, query: this.#table?.toQuery() });
      this.#down();
      this.#table = table;
      this.#mounted = mount(this, table, this.#options(locale, written.labels));
      if (scope!.getComputedStyle(this).display === 'inline') this.style.display = 'block';
      let query = table.toQuery();
      // what is picked, not the search and sort that getSelection() carries along
      const picked = () => {
        const s = table.getSelection();
        return JSON.stringify([s.allMatching, s.ids, s.except]);
      };
      let selection = picked();
      this.#stop = table.subscribe(() => {
        const nextQuery = table.toQuery();
        if (nextQuery !== query) this.#send('change', { query: (query = nextQuery) });
        const next = picked();
        if (next !== selection) {
          selection = next;
          this.#send('selection', table.getSelection());
        }
      });
      this.#send('ready', { table });
    }

    #options(locale: string | undefined, labels: unknown): MountOptions<Row> {
      const flag = (name: string, byDefault: boolean) => (this.hasAttribute(name) ? this.getAttribute(name) !== 'false' : byDefault);
      const number = (name: string): number | undefined => {
        const text = (this.getAttribute(name) ?? '').trim();
        return /^[0-9]+$/.test(text) ? Number(text) : undefined;
      };
      const language = this.getAttribute('messages');
      const layout = this.getAttribute('layout');
      const sizes = (this.getAttribute('page-sizes') ?? '').split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0);
      return {
        caption: this.getAttribute('caption') ?? '',
        locale,
        messages: this.#messages ?? (language === 'id' ? 'id' : 'en'),
        selectable: flag('selectable', true),
        filters: flag('filters', true) && {
          live: flag('filter-live', false),
          keepOpen: flag('filter-keep-open', false),
          layout: this.getAttribute('filter-layout') === 'horizontal' ? 'horizontal' : 'vertical',
          selectAll: flag('filter-select-all', false),
        },
        columnsMenu: flag('columns-menu', true),
        cardBelow: number('card-below'),
        layout: layout === 'table' || layout === 'cards' ? layout : 'auto',
        syncUrl: flag('sync-url', false),
        endless: flag('endless', false),
        editing: flag('editing', true),
        dragColumns: this.hasAttribute('drag-columns') ? this.getAttribute('drag-columns') !== 'false' : undefined,
        pageSizes: sizes.length > 0 ? sizes : undefined,
        cardHeading: number('card-heading') as MountOptions<Row>['cardHeading'],
        unstyled: flag('unstyled', false),
        render: this.#render ?? undefined,
        valueLabels: this.#valueLabels ?? (labels as MountOptions<Row>['valueLabels']),
        canEdit: this.#canEdit ?? undefined,
        onEdit: (change: Change<Row>) => void this.#send('edit', change),
        onRowActivate: flag('open-rows', false) ? (row: RowView<Row>) => void this.#send('activate', row) : undefined,
      };
    }

    #send(name: string, detail: unknown): void {
      this.dispatchEvent(new scope!.CustomEvent('plaidgrid:' + name, { bubbles: true, detail }));
    }

    #down(): void {
      this.#stop?.();
      this.#stop = null;
      this.#mounted?.destroy();
      this.#mounted = null;
      this.#table?.destroy();
      this.#table = null;
    }
  }

  scope.customElements.define(name, PlaidGrid);
  return PlaidGrid;
}

// importing the file in a browser defines <plaid-grid>; on a server it does nothing
definePlaidGrid();

declare global {
  interface HTMLElementTagNameMap {
    'plaid-grid': PlaidGridElement;
  }
}
