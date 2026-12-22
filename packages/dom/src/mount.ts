// SPDX-License-Identifier: MIT
// mount(): draws a core table as real HTML with no framework. Read-only in v1, and it follows the W3C table pattern (not the
// grid pattern), so normal Tab order and a screen reader's table commands work. Cell text is always set as text, never as HTML.

import type { CellView, DefinedColumn, FilterSpec, HeaderView, RowView, Table, View } from '@plaidgrid/core';
import { pickMessages } from './messages.ts';
import type { Messages } from './messages.ts';

/** The parts a `classes` map can add class names to, for Tailwind, Bootstrap or a project's own CSS. */
export type Part =
  | 'root'
  | 'toolbar'
  | 'search'
  | 'input'
  | 'filters'
  | 'columns'
  | 'selection'
  | 'scroll'
  | 'table'
  | 'row'
  | 'cell'
  | 'footer'
  | 'status'
  | 'pager'
  | 'button';

export interface MountOptions<Row> {
  /** The table's caption, which also names it for screen readers. */
  caption: string;
  /** Built-in 'en' (the default) or 'id', or a project's own strings laid over English. */
  messages?: 'en' | 'id' | Partial<Messages>;
  /** For the numbers in the status line and pager; cells follow the core table's own locale. */
  locale?: string;
  /** Keep the state in the address, so a link opens the same view and Back restores the one before. One table per page. */
  syncUrl?: boolean;
  /** A check box per row and one for the page. Default true. */
  selectable?: boolean;
  /** A filter form built from the definition's filters. Default true when it has any. */
  filters?: boolean;
  /** A menu to show, hide and move columns. Default true. */
  columnsMenu?: boolean;
  /** Page sizes to offer; the definition's own size is always added, and none above its maxSize is kept. */
  pageSizes?: number[];
  /** A cell's own content: it must return a Node; a string is set as text. */
  render?: Partial<Record<string, (cell: CellView, row: Row) => Node | string>>;
  /** Words for values, such as { status: { late: 'Overdue' } }, used in cells and in the filter form. */
  valueLabels?: Record<string, Record<string, string>>;
  /** Makes each row's label cell a button; a click elsewhere on the row does the same. */
  onRowActivate?: (row: RowView<Row>) => void;
  /** Leaves out the `pg` class that plaidgrid.css styles under, so only your own classes apply. */
  unstyled?: boolean;
  /** Extra class names for each part. */
  classes?: Partial<Record<Part, string>>;
}

export interface Mounted<Row> {
  readonly table: Table<Row>;
  readonly element: HTMLElement;
  /** Drops listeners and timers and empties the element; the core table stays as it was. */
  destroy(): void;
}

let lastId = 0;
const SEARCH_WAIT = 250;
const INTERACTIVE = 'a,button,input,select,textarea,label,summary,details,[tabindex]';

export function mount<Row>(element: HTMLElement, table: Table<Row>, options: MountOptions<Row>): Mounted<Row> {
  if (!element || typeof element.ownerDocument !== 'object') throw new TypeError('mount needs an element');
  if (!options || typeof options.caption !== 'string') throw new TypeError('mount needs options.caption');
  const doc = element.ownerDocument;
  const win = doc.defaultView;
  const spec = table.spec;
  const t = pickMessages(options.messages);
  const classes = options.classes ?? {};
  const render = options.render ?? {};
  const labels = options.valueLabels ?? {};
  const selectable = options.selectable !== false;
  const filtersOn = options.filters !== false && spec.filters.length > 0;
  const columnsOn = options.columnsMenu !== false;
  const numbers = typeof Intl !== 'undefined' ? new Intl.NumberFormat(options.locale) : null;
  const num = (n: number) => (numbers ? numbers.format(n) : String(n));
  const columnById: Record<string, DefinedColumn> = {};
  for (const c of spec.columns) columnById[c.id] = c;
  const uid = () => 'pg' + ++lastId;
  const cleanups: (() => void)[] = [];

  // ------------------------------------------------------------------ helpers
  function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, string | null> | null, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
    const el = doc.createElement(tag);
    if (attrs) for (const k in attrs) if (attrs[k] !== null) el.setAttribute(k, attrs[k] as string);
    for (const kid of kids) el.append(kid);
    return el;
  }
  function part<E extends HTMLElement>(el: E, name: Part, base: string): E {
    el.className = (base + ' ' + (classes[name] ?? '')).trim();
    return el;
  }
  function on(target: EventTarget, type: string, fn: (e: Event) => void): void {
    target.addEventListener(type, fn);
    cleanups.push(() => target.removeEventListener(type, fn));
  }
  function button(text: string, key: string, extra?: Record<string, string | null>): HTMLButtonElement {
    return part(h('button', { type: 'button', 'data-pg-key': key, ...extra }, text), 'button', 'pg-button');
  }
  function sr(text: string): HTMLSpanElement {
    return h('span', { class: 'pg-sr' }, text);
  }
  function valueText(columnId: string, value: string): string {
    const words = labels[columnId];
    return words && Object.prototype.hasOwnProperty.call(words, value) ? words[value] : value;
  }
  /** Rebuilds a part of the screen and puts the focus back on the element with the same data-pg-key, if it was inside. */
  function keepFocus(container: HTMLElement, build: () => void, fallback?: string): void {
    const active = doc.activeElement as HTMLElement | null;
    const key = active && container.contains(active) ? active.getAttribute('data-pg-key') : null;
    build();
    if (key) {
      const again = (container.querySelector('[data-pg-key="' + key + '"]') ?? (fallback ? container.querySelector(fallback) : null)) as HTMLElement | null;
      if (again && again !== doc.activeElement) again.focus();
    }
  }

  // ------------------------------------------------------------------ the frame
  element.textContent = '';
  if (!options.unstyled) element.classList.add('pg');
  if (classes.root) for (const c of classes.root.split(/\s+/)) if (c) element.classList.add(c);
  element.classList.add('pg-root');

  const toolbar = part(h('div'), 'toolbar', 'pg-toolbar');
  const searchId = uid();
  const searchInput = part(h('input', { id: searchId, type: 'search', autocomplete: 'off', 'data-pg-key': 'search' }), 'input', 'pg-input');
  if (spec.search) {
    searchInput.maxLength = spec.search.maxLength;
    toolbar.append(part(h('div', null, h('label', { for: searchId }, t.search), searchInput), 'search', 'pg-search'));
  }

  const filterBox = part(h('details'), 'filters', 'pg-filters');
  const filterSummary = h('summary', { 'data-pg-key': 'filters' }, t.filters);
  const filterForm = h('form', { class: 'pg-filter-form' });
  // params(): the raw query values the field stands for; write(): shows the table's current value
  const filterFields: { spec: FilterSpec; params: () => string[]; write: (values: string[]) => void; mark: (bad: boolean) => void }[] = [];
  if (filtersOn) {
    for (const f of spec.filters) filterForm.append(filterField(f));
    filterForm.append(h('div', { class: 'pg-filter-actions' }, part(h('button', { type: 'submit' }, t.apply), 'button', 'pg-button pg-primary'), part(h('button', { type: 'reset' }, t.reset), 'button', 'pg-button')));
    filterBox.append(filterSummary, filterForm);
    toolbar.append(filterBox);
  }

  const columnBox = part(h('details'), 'columns', 'pg-columns');
  const columnList = h('ul', { class: 'pg-column-list' });
  if (columnsOn) {
    columnBox.append(h('summary', { 'data-pg-key': 'columns' }, t.columns), columnList);
    toolbar.append(columnBox);
  }

  const selectionBar = part(h('div', { hidden: '' }), 'selection', 'pg-selection');
  const tableEl = part(h('table'), 'table', 'pg-table');
  const captionEl = h('caption', null, options.caption);
  const colgroup = h('colgroup');
  const headRow = h('tr');
  const thead = h('thead', null, headRow);
  const tbody = h('tbody');
  tableEl.append(captionEl, colgroup, thead, tbody);
  const scroll = part(h('div'), 'scroll', 'pg-scroll');
  scroll.append(tableEl);

  const errorText = h('p', null, t.error);
  const retry = button(t.retry, 'retry');
  const errorBox = h('div', { class: 'pg-error', role: 'alert', hidden: '' }, errorText, retry);

  const statusEl = part(h('p', { 'aria-live': 'polite', 'aria-atomic': 'true' }), 'status', 'pg-status');
  const sizeId = uid();
  const sizeSelect = part(h('select', { id: sizeId, 'data-pg-key': 'size' }), 'input', 'pg-input');
  const sizes: number[] = [];
  for (const n of [...(options.pageSizes ?? [10, 20, 50, 100]), spec.paging.size]) if (n >= 1 && n <= spec.paging.maxSize && Math.floor(n) === n && sizes.indexOf(n) < 0) sizes.push(n);
  sizes.sort((a, b) => a - b);
  for (const n of sizes) sizeSelect.append(h('option', { value: String(n) }, num(n)));
  const sizeBox = h('div', { class: 'pg-size' }, h('label', { for: sizeId }, t.perPage), sizeSelect);
  const pagerList = h('ul');
  const pager = part(h('nav', { 'aria-label': t.pages }), 'pager', 'pg-pager');
  pager.append(pagerList);
  const footer = part(h('div'), 'footer', 'pg-footer');
  footer.append(statusEl, sizes.length > 1 ? sizeBox : '', pager);

  element.append(toolbar, selectionBar, scroll, errorBox, footer);

  // ------------------------------------------------------------------ filter form
  function filterField(f: FilterSpec): HTMLElement {
    const col = columnById[f.column];
    const label = t.filter(col.title, f.op);
    const id = uid();
    const key = 'filter-' + f.name;
    if (f.op === 'in' && col.allowed) {
      const boxes = col.allowed.map((v) => h('input', { type: 'checkbox', value: v, 'data-pg-key': key + '-' + v }));
      const set = h('fieldset', { class: 'pg-field pg-checks' }, h('legend', null, label), ...boxes.map((b) => h('label', null, b, ' ' + valueText(col.id, b.value))));
      filterFields.push({
        spec: f,
        params: () => {
          // repeated values are never split; a single one gets a blank second value for the same reason
          const picked = boxes.filter((b) => b.checked).map((b) => b.value);
          return picked.length === 1 ? [picked[0], ''] : picked;
        },
        write: (values) => boxes.forEach((b) => (b.checked = values.indexOf(b.value) >= 0)),
        mark: (bad) => set.toggleAttribute('data-pg-invalid', bad),
      });
      return set;
    }
    let input: HTMLInputElement | HTMLSelectElement;
    if ((f.op === 'eq' && col.allowed) || col.kind === 'bool') {
      const choices: [string, string][] = col.kind === 'bool' ? [['true', t.yes], ['false', t.no]] : (col.allowed ?? []).map((v) => [v, valueText(col.id, v)]);
      input = h('select', { id, name: f.name, 'data-pg-key': key }, h('option', { value: '' }, t.any), ...choices.map(([v, text]) => h('option', { value: v }, text)));
    } else {
      const number = col.kind === 'int' || col.kind === 'decimal';
      input = h('input', { id, name: f.name, type: col.kind === 'date' ? 'date' : 'text', inputmode: number ? (col.kind === 'int' ? 'numeric' : 'decimal') : null, autocomplete: 'off', 'data-pg-key': key });
    }
    part(input, 'input', 'pg-input');
    const field = input;
    filterFields.push({
      spec: f,
      params: () => (field.value.trim() === '' ? [] : [field.value.trim()]), // given once, an in value is a comma list
      write: (values) => (field.value = values.join(',')),
      mark: (bad) => (bad ? field.setAttribute('aria-invalid', 'true') : field.removeAttribute('aria-invalid')),
    });
    return h('div', { class: 'pg-field' }, h('label', { for: id }, label), input);
  }

  /** Puts every filter at once through the query, so the change is one step (one load, one history entry). */
  function applyFilters(values: Record<string, string[]>): void {
    const params = new URLSearchParams(table.toQuery());
    for (const f of spec.filters) params.delete(f.name);
    params.delete('page');
    for (const f of spec.filters) for (const one of values[f.name] ?? []) params.append(f.name, one);
    table.fromQuery(params.toString());
  }

  if (filtersOn) {
    on(filterForm, 'submit', (e) => {
      e.preventDefault();
      const values: Record<string, string[]> = {};
      for (const field of filterFields) values[field.spec.name] = field.params();
      applyFilters(values);
    });
    on(filterForm, 'reset', (e) => {
      e.preventDefault();
      for (const field of filterFields) field.write([]);
      applyFilters({});
    });
  }

  function syncFilters(view: View<Row>): void {
    const count = Object.keys(view.filters).length;
    filterSummary.textContent = count ? t.filtersOn(count) : t.filters;
    const editing = filterForm.contains(doc.activeElement);
    for (const field of filterFields) {
      const v = view.filters[field.spec.name];
      if (!editing) field.write(v === undefined ? [] : Array.isArray(v) ? v : [v]);
      field.mark(view.problems.some((p) => p.param === field.spec.name));
    }
  }

  // ------------------------------------------------------------------ columns menu
  function syncColumns(): void {
    const state = table.getState().columns;
    const shown = state.order.filter((id) => state.hidden.indexOf(id) < 0).length;
    keepFocus(columnList, () => {
      columnList.textContent = '';
      state.order.forEach((id, at) => {
        const col = columnById[id];
        const visible = state.hidden.indexOf(id) < 0;
        const box = h('input', { type: 'checkbox', 'data-pg-key': 'show-' + id });
        box.checked = visible;
        // the last shown column cannot be hidden; aria-disabled keeps it in the Tab order so focus is never lost
        if (visible && shown === 1) box.setAttribute('aria-disabled', 'true');
        box.addEventListener('click', (e) => {
          if (box.getAttribute('aria-disabled') === 'true') e.preventDefault();
          else table.setColumnHidden(id, !box.checked);
        });
        const up = button('↑', 'up-' + id, { 'aria-label': t.moveUp(col.title), 'aria-disabled': at === 0 ? 'true' : null });
        const down = button('↓', 'down-' + id, { 'aria-label': t.moveDown(col.title), 'aria-disabled': at === state.order.length - 1 ? 'true' : null });
        up.addEventListener('click', () => at > 0 && table.moveColumn(id, at - 1));
        down.addEventListener('click', () => at < state.order.length - 1 && table.moveColumn(id, at + 1));
        columnList.append(h('li', null, h('label', null, box, ' ' + col.title), h('span', { class: 'pg-move' }, up, down)));
      });
    });
  }

  // ------------------------------------------------------------------ header
  let headKey = '';
  const pageBox = h('input', { type: 'checkbox', 'aria-label': t.selectPage, 'data-pg-key': 'select-page' });
  on(pageBox, 'click', () => {
    const view = table.view();
    if (view.selection.page === 'all') table.unselect(view.rows.map((r) => r.id));
    else table.selectPage();
  });

  /** The column whose text names a row: the first priority 1 column shown, else the first column shown. */
  function labelColumn(headers: HeaderView[]): string | null {
    const first = headers.find((x) => columnById[x.id].priority === 1) ?? headers[0];
    return first ? first.id : null;
  }

  function renderHead(view: View<Row>): void {
    const key = JSON.stringify(view.headers);
    if (key === headKey) return;
    headKey = key;
    keepFocus(headRow, () => {
      headRow.textContent = '';
      colgroup.textContent = '';
      if (selectable) {
        headRow.append(h('th', { scope: 'col', class: 'pg-select' }, pageBox));
        colgroup.append(h('col', { class: 'pg-select-col' }));
      }
      const sorted = view.headers.filter((x) => x.sortIndex !== null).length;
      for (const x of view.headers) {
        const th = h('th', { scope: 'col', class: 'pg-align-' + x.align, 'data-pg-col': x.id });
        // aria-sort goes on the first sort column only, as ARIA asks; later ones say their place in hidden text
        if (x.sortIndex === 1) th.setAttribute('aria-sort', x.sort === 'desc' ? 'descending' : 'ascending');
        if (x.sortable) {
          const b = h('button', { type: 'button', class: 'pg-sort', 'data-pg-key': 'sort-' + x.id }, x.title);
          if (x.sort) {
            b.append(h('span', { class: 'pg-sort-icon', 'aria-hidden': 'true' }, (x.sort === 'asc' ? '▲' : '▼') + (sorted > 1 ? String(x.sortIndex) : '')));
            if (x.sortIndex !== 1) b.append(sr(', ' + (x.sort === 'asc' ? t.sortedAsc : t.sortedDesc) + ', ' + t.sortOrder(x.sortIndex as number)));
          }
          const id = x.id;
          b.addEventListener('click', (e) => table.sortBy(id, { add: (e as MouseEvent).shiftKey }));
          b.addEventListener('keydown', (e) => {
            const k = e as KeyboardEvent;
            if (k.key === 'Enter' && k.shiftKey) {
              k.preventDefault();
              table.sortBy(id, { add: true });
            }
          });
          th.append(b);
        } else th.append(x.title);
        headRow.append(th);
        colgroup.append(h('col', x.width !== null ? { style: 'width:' + x.width + 'px' } : null));
      }
    });
  }

  // ------------------------------------------------------------------ rows
  interface Drawn {
    tr: HTMLTableRowElement;
    row: Row;
    key: string;
    box: HTMLInputElement | null;
  }
  let drawn = new Map<string, Drawn>();
  const emptyRow = h('tr', { class: 'pg-empty' });
  const emptyCell = h('td', null, t.empty);
  emptyRow.append(emptyCell);

  function cellContent(cell: CellView, row: Row): Node | string {
    const own = render[cell.id];
    if (own) return own(cell, row); // a string is appended as text
    const col = columnById[cell.id];
    if (col.kind === 'bool' && cell.text !== '') return cell.text === 'true' ? t.yes : cell.text === 'false' ? t.no : cell.text;
    return labels[cell.id] ? valueText(cell.id, cell.text) : cell.text;
  }

  function drawRow(r: RowView<Row>, label: string | null, old: Drawn | undefined): Drawn {
    const tr = old ? old.tr : part(h('tr', { 'data-pg-id': r.id }), 'row', 'pg-row');
    tr.textContent = '';
    let box: HTMLInputElement | null = null;
    let labelText = r.id;
    for (const c of r.cells) if (c.id === label) labelText = c.text || r.id;
    if (selectable) {
      box = h('input', { type: 'checkbox', 'aria-label': t.selectRow(labelText), 'data-pg-key': 'select-' + r.id });
      const id = r.id;
      box.addEventListener('click', () => (box && box.checked ? table.select([id]) : table.unselect([id])));
      tr.append(part(h('td', { class: 'pg-select' }, box), 'cell', 'pg-cell'));
    }
    for (const c of r.cells) {
      const col = columnById[c.id];
      const isLabel = c.id === label;
      const cell = part(h(isLabel ? 'th' : 'td', isLabel ? { scope: 'row' } : null), 'cell', 'pg-cell pg-align-' + col.align);
      const content = cellContent(c, r.row);
      if (isLabel && options.onRowActivate) {
        const open = h('button', { type: 'button', class: 'pg-open', 'data-pg-key': 'open-' + r.id }, content);
        cell.append(open);
      } else cell.append(content);
      tr.append(cell);
    }
    return { tr, row: r.row, key: '', box };
  }

  function renderRows(view: View<Row>): void {
    const label = labelColumn(view.headers);
    const colsKey = JSON.stringify([view.headers.map((x) => x.id), label]);
    const next = new Map<string, Drawn>();
    const wanted: HTMLTableRowElement[] = [];
    for (const r of view.rows) {
      let d = drawn.get(r.id);
      const textKey = colsKey + r.cells.map((c) => c.text).join('\u0001');
      if (!d || d.row !== r.row || d.key !== textKey) {
        d = drawRow(r, label, d);
        d.key = textKey;
        d.row = r.row;
      }
      if (d.box) d.box.checked = r.selected;
      d.tr.classList.toggle('pg-selected', r.selected);
      next.set(r.id, d);
      wanted.push(d.tr);
    }
    if (view.rows.length === 0 && view.status !== 'loading') {
      emptyCell.colSpan = view.headers.length + (selectable ? 1 : 0);
      wanted.push(emptyRow);
    }
    // move only what is out of place, so a focused check box keeps its focus
    wanted.forEach((tr, i) => {
      if (tbody.children[i] !== tr) tbody.insertBefore(tr, tbody.children[i] ?? null);
    });
    while (tbody.children.length > wanted.length) (tbody.lastElementChild as Element).remove();
    drawn = next;
  }

  if (options.onRowActivate) {
    const activate = options.onRowActivate;
    on(tbody, 'click', (e) => {
      const target = e.target as Element;
      const tr = target.closest ? target.closest('tr[data-pg-id]') : null;
      if (!tr) return;
      const inside = target.closest(INTERACTIVE);
      if (inside && !(inside as HTMLElement).classList.contains('pg-open')) return;
      const view = table.view();
      const id = tr.getAttribute('data-pg-id');
      const r = view.rows.find((x) => x.id === id);
      if (r) activate(r);
    });
  }

  // ------------------------------------------------------------------ selection bar, status, pager
  function renderSelection(view: View<Row>): void {
    pageBox.checked = view.selection.page === 'all';
    pageBox.indeterminate = view.selection.page === 'some';
    pageBox.disabled = view.rows.length === 0;
    const total = num(view.total);
    keepFocus(selectionBar, () => {
      selectionBar.textContent = '';
      if (!selectable) return;
      if (view.selection.allMatching) {
        selectionBar.append(h('span', null, t.allSelected(total)), ' ');
      } else if (view.selection.page === 'all' && view.total > view.rows.length) {
        const all = button(t.selectAllMatching(total), 'select-all');
        all.addEventListener('click', () => table.selectAllMatching());
        selectionBar.append(all, ' ');
      }
      if (view.selection.count > 0) {
        const clear = button(t.clearSelection, 'clear-selection');
        clear.addEventListener('click', () => {
          table.clearSelection();
          pageBox.focus();
        });
        selectionBar.append(clear);
      }
    });
    selectionBar.hidden = selectionBar.childNodes.length === 0;
  }

  function statusText(view: View<Row>): string {
    if (view.status === 'loading' && view.rows.length === 0) return t.loading;
    if (view.status === 'error') return t.error;
    let text = view.total === 0 ? t.empty : t.shown(num(view.from), num(view.to), num(view.total));
    if (selectable && view.selection.count > 0) text += ' · ' + t.selected(num(view.selection.count));
    return text;
  }

  let pagerKey = '';
  function renderPager(view: View<Row>): void {
    const key = JSON.stringify([view.window, view.page, view.pages, view.paging]);
    if (key === pagerKey) return;
    pagerKey = key;
    keepFocus(pager, () => {
      pagerList.textContent = '';
      pager.hidden = view.paging !== 'pages' || view.pages <= 1;
      if (pager.hidden) return;
      const goTo = (n: number, text: string, keyName: string, extra?: Record<string, string | null>) => {
        const b = button(text, keyName, extra);
        b.addEventListener('click', () => {
          if (b.getAttribute('aria-disabled') !== 'true') table.goToPage(n);
        });
        return h('li', null, b);
      };
      pagerList.append(goTo(view.page - 1, '‹', 'prev', { 'aria-label': t.previous, 'aria-disabled': view.page <= 1 ? 'true' : null }));
      for (const w of view.window) {
        if (w === '…') pagerList.append(h('li', { class: 'pg-gap', 'aria-hidden': 'true' }, '…'));
        else pagerList.append(goTo(w, num(w), 'page-' + w, { 'aria-label': t.page(num(w)), 'aria-current': w === view.page ? 'page' : null }));
      }
      pagerList.append(goTo(view.page + 1, '›', 'next', { 'aria-label': t.next, 'aria-disabled': view.page >= view.pages ? 'true' : null }));
    }, '[aria-current="page"]'); // a page number that left the window hands the focus to the current page
  }

  // ------------------------------------------------------------------ search and size
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  function searchNow(): void {
    if (searchTimer !== undefined) clearTimeout(searchTimer);
    searchTimer = undefined;
    if (searchInput.value !== table.view().search) table.setSearch(searchInput.value);
  }
  on(searchInput, 'input', () => {
    if (searchTimer !== undefined) clearTimeout(searchTimer);
    searchTimer = setTimeout(searchNow, SEARCH_WAIT);
  });
  on(searchInput, 'keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter') {
      e.preventDefault();
      searchNow();
    }
  });
  cleanups.push(() => searchTimer !== undefined && clearTimeout(searchTimer));
  on(sizeSelect, 'change', () => table.setPageSize(Number(sizeSelect.value)));
  on(retry, 'click', () => table.refresh());

  // ------------------------------------------------------------------ the address
  let lastQuery = table.toQuery();
  let popping = false;
  let typing = false; // the last entry was a search change: the next one replaces it
  const own = new Set<string>(['sort', 'page', 'per_page', ...spec.filters.map((f) => f.name)]);
  if (spec.search) own.add(spec.search.name);
  function withoutTable(params: URLSearchParams): URLSearchParams {
    const out = new URLSearchParams();
    params.forEach((v, k) => {
      if (!own.has(k)) out.append(k, v);
    });
    return out;
  }
  function writeAddress(): void {
    if (!win) return;
    const q = table.toQuery();
    if (q === lastQuery) return;
    const before = new URLSearchParams(lastQuery);
    const after = new URLSearchParams(q);
    lastQuery = q;
    if (popping) return;
    // a change adds an entry, so Back undoes it; a search change right after another replaces it, so typing adds one entry
    const name = spec.search ? spec.search.name : 'q';
    for (const p of [before, after]) {
      p.delete(name);
      p.delete('page');
    }
    const searchOnly = before.toString() === after.toString();
    const replace = searchOnly && typing;
    typing = searchOnly;
    const rest = withoutTable(new URLSearchParams(win.location.search)).toString();
    const both = [rest, q].filter((x) => x !== '').join('&');
    const url = win.location.pathname + (both ? '?' + both : '') + win.location.hash;
    try {
      if (replace) win.history.replaceState(win.history.state, '', url);
      else win.history.pushState(win.history.state, '', url);
    } catch {
      // a sandboxed frame can refuse to change its address; the table works the same without it
    }
  }
  if (options.syncUrl && win) {
    table.fromQuery(win.location.search);
    lastQuery = table.toQuery();
    on(win, 'popstate', () => {
      popping = true;
      try {
        table.fromQuery(win.location.search);
      } finally {
        popping = false;
      }
    });
  }

  // ------------------------------------------------------------------ draw
  let layoutKey = '';
  function draw(view: View<Row>): void {
    renderHead(view);
    renderRows(view);
    const busy = view.status === 'loading';
    tableEl.setAttribute('aria-busy', busy ? 'true' : 'false');
    element.classList.toggle('pg-busy', busy);
    errorBox.hidden = view.status !== 'error';
    statusEl.textContent = statusText(view);
    renderSelection(view);
    renderPager(view);
    if (sizes.indexOf(view.perPage) >= 0) sizeSelect.value = String(view.perPage);
    if (doc.activeElement !== searchInput && searchInput.value !== view.search) searchInput.value = view.search;
    if (filtersOn) syncFilters(view);
    const lk = JSON.stringify(table.getState().columns);
    if (columnsOn && lk !== layoutKey) {
      layoutKey = lk;
      syncColumns();
    }
    if (options.syncUrl) writeAddress();
  }

  const unsubscribe = table.subscribe(draw);
  cleanups.push(unsubscribe);
  draw(table.view());

  return {
    table,
    element,
    destroy() {
      for (const fn of cleanups.splice(0)) fn();
      element.textContent = '';
      element.classList.remove('pg', 'pg-root', 'pg-busy');
    },
  };
}
