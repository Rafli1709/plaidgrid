// SPDX-License-Identifier: MIT
// mount(): draws a core table as real HTML with no framework. It follows the W3C table pattern (not the grid pattern), so
// normal Tab order and a screen reader's table commands work; a cell that can be edited has a button that opens it. Below a
// width it draws the same rows as a list of cards instead (the phone view), from the same core table and state. Cell text is
// always set as text, never as HTML.

import type { CellView, Change, DefinedColumn, EditProblem, EditResult, FilterSpec, HeaderView, RowView, Table, View } from '@plaidgrid/core';
import { pickMessages } from './messages.ts';
import type { Messages } from './messages.ts';
import { icon } from './icons.ts';
import type { IconName } from './icons.ts';
import { example, inputText, numberMarks, typedText } from './values.ts';
import { applyPin, measurePins, pinPlaces } from './pin.ts';
import type { Pins } from './pin.ts';
import { dragHeaders, dragRows } from './drag.ts';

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
  | 'button'
  | 'cards'
  | 'card'
  | 'sheet';

/** Which way the rows are drawn: a wide table, or a list of cards for phones and narrow panels. */
export type Layout = 'table' | 'cards';

/** How the filter form works. */
export interface FilterMenu {
  /** Each change filters at once, and the form has no Apply button. Default false. */
  live?: boolean;
  /** Apply leaves the menu open. Default false: it closes, unless a value could not be used. */
  keepOpen?: boolean;
  /** 'vertical' (the default): each filter is a column with its choices under each other. 'horizontal': each is a line. */
  layout?: 'vertical' | 'horizontal';
  /** A "Select all" above each list of check boxes. Default false. */
  selectAll?: boolean;
}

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
  /** A filter form built from the definition's filters, or how it should work. Default true when it has any. */
  filters?: boolean | FilterMenu;
  /** A menu to show, hide and move columns. Default true. */
  columnsMenu?: boolean;
  /** Page sizes to offer; the definition's own size is always added, and none above its maxSize is kept. */
  pageSizes?: number[];
  /** A cell's own content: it must return a Node; a string is set as text. `cell.text` is the word valueLabels has for the
   *  value, if any; `cell.value` is the value itself. */
  render?: Partial<Record<string, (cell: CellView, row: Row) => Node | string>>;
  /** Words for values, such as { status: { late: 'Overdue' } }, used in cells and in the filter form. */
  valueLabels?: Record<string, Record<string, string>>;
  /** Makes each row's label cell a button; a click elsewhere on the row does the same. */
  onRowActivate?: (row: RowView<Row>) => void;
  /** Editing the columns the definition marks editable: a button on each such cell (double-click too, without onRowActivate),
   *  or on a card a sheet with its fields. Default true; server rows also need the table's save option. */
  editing?: boolean;
  /** Which cells may be edited, for the screen only: the server must check who may change what. */
  canEdit?: (row: Row, column: string) => boolean;
  /** After a change is stored. */
  onEdit?: (change: Change<Row>) => void;
  /** Moving a column by dragging its header with a mouse or a pen. Default: on when the columns menu is. */
  dragColumns?: boolean;
  /** Cards only: load the next cards when the end of the list comes near, without pressing Show more. Default false. */
  endless?: boolean;
  /** Leaves out the `pg` class that plaidgrid.css styles under, so only your own classes apply. */
  unstyled?: boolean;
  /** Extra class names for each part. */
  classes?: Partial<Record<Part, string>>;
  /** Cards replace the table when the element is narrower than this many px. Default 640; 0 turns cards off. */
  cardBelow?: number;
  /** 'table' or 'cards' forces one layout; 'auto' (the default) follows the element's width and cardBelow. */
  layout?: Layout | 'auto';
  /** The heading level of each card's title, to fit the page's own headings. Default 3. */
  cardHeading?: 2 | 3 | 4 | 5 | 6;
  /** A link shown beside Try again when a load fails, to the same view as a page the server prints itself. `true` links to
   *  this page with the table's query in its address (other parameters kept); a function gets the query and returns the link. */
  fallbackLink?: boolean | ((query: string) => string);
}

export interface Mounted<Row> {
  readonly table: Table<Row>;
  readonly element: HTMLElement;
  /** The layout on screen now. */
  layout(): Layout;
  /** Draws the rows again, such as after what canEdit or render depend on has changed. */
  redraw(): void;
  /** Drops listeners and timers and empties the element; the core table stays as it was. */
  destroy(): void;
}

let lastId = 0;
const SEARCH_WAIT = 250;
const INTERACTIVE = 'a,button,input,select,textarea,label,summary,details,[tabindex]';

/** This page's path, safe to use as an address: a path that starts with // would be read as the name of another site. */
export function pagePath(win: Window): string {
  const path = win.location.pathname;
  return path.slice(0, 2) === '//' ? '/.' + path : path;
}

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
  const menu: FilterMenu = typeof options.filters === 'object' && options.filters !== null ? options.filters : {};
  const columnsOn = options.columnsMenu !== false;
  const cardBelow = typeof options.cardBelow === 'number' && options.cardBelow >= 0 ? options.cardBelow : 640;
  const forced: Layout | null = options.layout === 'table' || options.layout === 'cards' ? options.layout : null;
  // with cards off and no layout forced, the core's own paging mode is left alone
  const cardsOff = forced === null && cardBelow === 0;
  const headingTag = ('h' + (options.cardHeading && options.cardHeading >= 2 && options.cardHeading <= 6 ? options.cardHeading : 3)) as 'h3';
  const sortable = spec.columns.some((c) => c.sortable);
  const numbers = typeof Intl !== 'undefined' ? new Intl.NumberFormat(options.locale) : null;
  const num = (n: number) => (numbers ? numbers.format(n) : String(n));
  const columnById: Record<string, DefinedColumn> = {};
  for (const c of spec.columns) columnById[c.id] = c;
  const uid = () => 'pg' + ++lastId;
  const cleanups: (() => void)[] = [];
  const editingOn = options.editing !== false && spec.columns.some((c) => c.editable);
  const dragOn = options.dragColumns ?? columnsOn;
  const marks = numberMarks(table.locale);
  let pins: Pins = { select: undefined, columns: {} };
  const Observer = win && typeof win.ResizeObserver === 'function' ? win.ResizeObserver : undefined;
  const later = (fn: () => void): number => (typeof win?.requestAnimationFrame === 'function' ? win.requestAnimationFrame(fn) : (setTimeout(fn, 16) as unknown as number));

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
  /** A button that shows only an icon: its name is for the screen reader and the tooltip. */
  function iconButton(name: IconName, label: string, key: string, kind: string, extra?: Record<string, string | null>): HTMLButtonElement {
    const b = part(h('button', { type: 'button', 'data-pg-key': key, 'aria-label': label, title: label, ...extra }), 'button', 'pg-button pg-icon-button ' + kind);
    b.append(icon(doc, name));
    return b;
  }
  function focusKey(container: HTMLElement, key: string): HTMLElement | null {
    const found = Array.from(container.querySelectorAll<HTMLElement>('[data-pg-key]')).find((el) => el.getAttribute('data-pg-key') === key) ?? null;
    if (found && found !== doc.activeElement) found.focus();
    return found;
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
    if (key && !focusKey(container, key) && fallback) (container.querySelector(fallback) as HTMLElement | null)?.focus();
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
  const filterForm = h('form', { class: 'pg-filter-form' + (menu.layout === 'horizontal' ? ' pg-horizontal' : '') });
  const typedNames = spec.search ? [spec.search.name] : []; // the query parameters that change while someone types
  // params(): the raw query values the field stands for; write(): shows the table's current value
  const filterFields: { spec: FilterSpec; params: () => string[]; write: (values: string[]) => void; mark: (bad: boolean) => void }[] = [];
  if (filtersOn) {
    filterForm.append(h('div', { class: 'pg-filter-fields' }, ...spec.filters.map(filterField)), h('div', { class: 'pg-filter-actions' }, menu.live ? '' : part(h('button', { type: 'submit' }, t.apply), 'button', 'pg-button pg-primary'), part(h('button', { type: 'reset' }, t.reset), 'button', 'pg-button')));
    filterBox.append(filterSummary, filterForm);
    toolbar.append(filterBox);
  }

  const columnBox = part(h('details'), 'columns', 'pg-columns');
  const columnList = h('ul', { class: 'pg-column-list' });
  if (columnsOn) {
    columnBox.append(h('summary', { 'data-pg-key': 'columns' }, t.columns), columnList);
    toolbar.append(columnBox);
  }

  // The phone bar: Sort and Filter open bottom sheets, and one check box picks every card shown. Hidden in the table layout.
  const sortNow = h('span', { class: 'pg-sort-now' });
  const sortButton = button(t.sort, 'sort-sheet', { 'aria-haspopup': 'dialog', hidden: '' });
  sortButton.append(sortNow);
  const filterButton = button(t.filters, 'filter-sheet', { 'aria-haspopup': 'dialog', hidden: '' });
  const shownBox = h('input', { type: 'checkbox', 'data-pg-key': 'select-shown' });
  const shownLabel = h('label', { class: 'pg-select-shown', hidden: '' }, shownBox, ' ' + t.selectShown);
  if (sortable) toolbar.append(sortButton);
  if (filtersOn) toolbar.append(filterButton);
  if (selectable) toolbar.append(shownLabel);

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

  // The cards: a list named by the caption, one <li><article> per row.
  const cardsCaptionId = uid();
  const cardList = part(h('ul', { 'aria-labelledby': cardsCaptionId }), 'cards', 'pg-cards');
  const cardsEmpty = h('p', { class: 'pg-cards-empty', hidden: '' }, t.empty);
  const cardsBox = h('div', { class: 'pg-cards-box', hidden: '' }, h('p', { id: cardsCaptionId, class: 'pg-cards-caption' }, options.caption), cardList, cardsEmpty);

  const errorText = h('p', null, t.error);
  const retry = button(t.retry, 'retry');
  const errorBox = h('div', { class: 'pg-error', role: 'alert', hidden: '' }, errorText, retry);
  const plainLink = options.fallbackLink ? part(h('a', { 'data-pg-key': 'plain-page', href: '' }, t.plainPage), 'button', 'pg-plain') : null;
  if (plainLink) errorBox.append(plainLink);

  const statusEl = part(h('p', { 'aria-live': 'polite', 'aria-atomic': 'true' }), 'status', 'pg-status');
  const sizeId = uid();
  const sizeSelect = part(h('select', { id: sizeId, 'data-pg-key': 'size' }), 'input', 'pg-input');
  const sizes: number[] = [];
  for (const n of [...(options.pageSizes ?? [10, 20, 50, 100]), spec.paging.size]) if (n >= 1 && n <= spec.paging.maxSize && Math.floor(n) === n && sizes.indexOf(n) < 0) sizes.push(n);
  sizes.sort((a, b) => a - b);
  for (const n of sizes) sizeSelect.append(h('option', { value: String(n) }, num(n)));
  const sizeBox = h('div', { class: 'pg-size' }, h('label', { for: sizeId }, t.perPage), sizeSelect);
  const pagerList = h('ul');
  // named after its table, so two tables on one page do not give two landmarks the same name
  const pager = part(h('nav', { 'aria-label': options.caption ? t.pages + ': ' + options.caption : t.pages }), 'pager', 'pg-pager');
  pager.append(pagerList);
  const moreButton = button(t.showMore, 'show-more', { hidden: '' });
  moreButton.classList.add('pg-more');
  const footer = part(h('div'), 'footer', 'pg-footer');
  footer.append(statusEl, moreButton, sizes.length > 1 ? sizeBox : '', pager);

  // ------------------------------------------------------------------ bottom sheets (native <dialog>)
  let opener: HTMLElement | null = null;
  let openerKey: string | null = null;
  function sheet(title: string, key: string): { dialog: HTMLDialogElement; body: HTMLDivElement; title: HTMLElement } {
    const titleId = uid();
    const dialog = part(h('dialog', { 'aria-labelledby': titleId }), 'sheet', 'pg-sheet');
    const close = button('×', key + '-close', { 'aria-label': t.close });
    const body = h('div', { class: 'pg-sheet-body' });
    const heading = h('p', { id: titleId, class: 'pg-sheet-title' }, title);
    dialog.append(h('div', { class: 'pg-sheet-inner' }, h('div', { class: 'pg-sheet-head' }, heading, close), body));
    on(close, 'click', () => closeSheet(dialog));
    // the dialog's own box is only hit outside its content, on the backdrop: a tap there closes it
    on(dialog, 'click', (e) => e.target === dialog && closeSheet(dialog));
    on(dialog, 'close', () => afterClose());
    return { dialog, body, title: heading };
  }
  function openSheet(dialog: HTMLDialogElement, from: HTMLElement): void {
    opener = from;
    openerKey = from.getAttribute('data-pg-key');
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    const first = dialog.querySelector('.pg-sheet-body select, .pg-sheet-body input, .pg-sheet-body button') as HTMLElement | null;
    if (first) first.focus();
  }
  function closeSheet(dialog: HTMLDialogElement): void {
    if (!dialog.hasAttribute('open')) return;
    if (typeof dialog.close === 'function') dialog.close(); // fires close, which runs afterClose
    else {
      dialog.removeAttribute('open');
      afterClose();
    }
  }
  function afterClose(): void {
    const back = opener;
    opener = null;
    if (back && back.isConnected && back.closest('[hidden]') === null) back.focus();
    else if (openerKey) focusKey(element, openerKey); // the button was drawn again, such as a card's after a save
    filterFormLeft();
  }

  const sortSheet = sheet(t.sort, 'sort');
  const sortForm = h('form', { class: 'pg-sheet-form' });
  const sortColumnId = uid();
  const sortOrderId = uid();
  const sortColumn = part(h('select', { id: sortColumnId, 'data-pg-key': 'sort-column' }), 'input', 'pg-input');
  const sortOrder = part(h('select', { id: sortOrderId, 'data-pg-key': 'sort-order' }, h('option', { value: 'asc' }, t.ascending), h('option', { value: 'desc' }, t.descending)), 'input', 'pg-input');
  const sortCancel = button(t.cancel, 'sort-cancel');
  sortForm.append(
    h('div', { class: 'pg-field' }, h('label', { for: sortColumnId }, t.sortBy), sortColumn),
    h('div', { class: 'pg-field' }, h('label', { for: sortOrderId }, t.order), sortOrder),
    h('div', { class: 'pg-filter-actions' }, part(h('button', { type: 'submit', 'data-pg-key': 'sort-apply' }, t.apply), 'button', 'pg-button pg-primary'), sortCancel),
  );
  sortSheet.body.append(sortForm);
  const filterSheet = sheet(t.filters, 'filter');
  const editSheet = editingOn ? sheet('', 'edit') : null;
  // said to a screen reader when a change is stored; not the status line, which would lose its count
  const saidEl = h('p', { class: 'pg-sr', role: 'status' });

  element.append(toolbar, selectionBar, scroll, cardsBox, errorBox, footer);
  if (sortable) element.append(sortSheet.dialog);
  if (filtersOn) element.append(filterSheet.dialog);
  if (editSheet) element.append(editSheet.dialog, saidEl);
  if (dragOn) element.classList.add('pg-drag');

  // ------------------------------------------------------------------ filter form
  function filterField(f: FilterSpec): HTMLElement {
    const col = columnById[f.column];
    const label = t.filter(col.title, f.op);
    const id = uid();
    const key = 'filter-' + f.name;
    if (f.op === 'in' && col.allowed) {
      const boxes = col.allowed.map((v) => h('input', { type: 'checkbox', value: v, 'data-pg-key': key + '-' + v }));
      const choices = h('div', { class: 'pg-choices' });
      // the core takes at most 50 values in one filter
      const all = menu.selectAll && boxes.length <= 50 ? h('input', { type: 'checkbox', 'data-pg-key': key + ':all' }) : null;
      const syncAll = () => {
        if (!all) return;
        const picked = boxes.filter((b) => b.checked).length;
        all.checked = picked === boxes.length;
        all.indeterminate = picked > 0 && picked < boxes.length;
      };
      if (all) {
        choices.append(h('label', { class: 'pg-all' }, all, t.selectAll));
        all.addEventListener('input', () => boxes.forEach((b) => (b.checked = all.checked)));
      }
      for (const b of boxes) {
        b.addEventListener('input', syncAll);
        choices.append(h('label', null, b, valueText(col.id, b.value)));
      }
      const set = h('fieldset', { class: 'pg-field pg-checks' }, h('legend', null, label), choices);
      filterFields.push({
        spec: f,
        params: () => {
          // repeated values are never split; a single one gets a blank second value for the same reason
          const picked = boxes.filter((b) => b.checked).map((b) => b.value);
          return picked.length === 1 ? [picked[0], ''] : picked;
        },
        write: (values) => {
          for (const b of boxes) b.checked = values.indexOf(b.value) >= 0;
          syncAll();
        },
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
      if (menu.live) typedNames.push(f.name);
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

  let filterTimer: ReturnType<typeof setTimeout> | undefined;
  function stopFilterTimer(): void {
    if (filterTimer !== undefined) clearTimeout(filterTimer);
    filterTimer = undefined;
  }
  cleanups.push(stopFilterTimer);
  function filterNow(): void {
    stopFilterTimer();
    const values: Record<string, string[]> = {};
    for (const field of filterFields) values[field.spec.name] = field.params();
    applyFilters(values);
  }
  /** The form was closed: what was typed a moment ago still counts when it filters by itself; what was not applied is undone. */
  function filterFormLeft(): void {
    if (!filtersOn) return;
    if (filterTimer !== undefined) filterNow();
    syncFilters(table.view(), true);
  }

  if (filtersOn) {
    on(filterForm, 'submit', (e) => {
      e.preventDefault();
      filterNow();
      // a value that could not be used keeps the form open, where its field is marked
      if (menu.live || table.view().problems.some((p) => spec.filters.some((f) => f.name === p.param))) return;
      closeSheet(filterSheet.dialog);
      if (!menu.keepOpen) closeMenu(filterBox, true);
    });
    if (menu.live) {
      on(filterForm, 'input', (e) => {
        const field = e.target as HTMLInputElement;
        if (field.tagName === 'SELECT' || field.type === 'checkbox') return filterNow();
        stopFilterTimer();
        filterTimer = setTimeout(filterNow, SEARCH_WAIT);
      });
      // Enter, or leaving the field
      on(filterForm, 'change', () => filterTimer !== undefined && filterNow());
    }
    on(filterForm, 'reset', (e) => {
      e.preventDefault();
      stopFilterTimer();
      for (const field of filterFields) field.write([]);
      applyFilters({});
    });
  }

  function syncFilters(view: View<Row>, left = false): void {
    const count = Object.keys(view.filters).length;
    filterSummary.textContent = count ? t.filtersOn(count) : t.filters;
    filterButton.textContent = filterSummary.textContent;
    const editing = !left && filterForm.contains(doc.activeElement);
    for (const field of filterFields) {
      const v = view.filters[field.spec.name];
      if (!editing) field.write(v === undefined ? [] : Array.isArray(v) ? v : [v]);
      field.mark(view.problems.some((p) => p.param === field.spec.name));
    }
  }

  // ------------------------------------------------------------------ the two menus: a press elsewhere or Escape closes them
  function closeMenu(box: HTMLDetailsElement, refocus: boolean): void {
    if (!box.open) return;
    box.open = false;
    if (refocus) (box.firstElementChild as HTMLElement).focus();
    if (box === filterBox) filterFormLeft();
    else if (picked !== null) {
      picked = null;
      syncColumns();
    }
  }
  on(filterBox, 'toggle', () => !filterBox.open && filterFormLeft()); // closed with its own button
  for (const box of [filterBox, columnBox]) {
    on(doc, 'pointerdown', (e) => {
      if (box.open && e.composedPath().indexOf(box) < 0) closeMenu(box, false);
    });
    on(box, 'keydown', (e) => {
      if ((e as KeyboardEvent).key !== 'Escape' || e.defaultPrevented || !box.open) return;
      e.preventDefault();
      closeMenu(box, true);
    });
  }

  // ------------------------------------------------------------------ columns menu
  let picked: string | null = null; // the column whose handle was pressed: the next handle pressed says where it goes
  const sideOf = (id: string) => table.getState().columns.pinned[id] ?? '';
  const placeAt = (id: string, other: string) => table.moveColumn(id, table.getState().columns.order.indexOf(other));
  function syncColumns(): void {
    const state = table.getState().columns;
    const shown = state.order.filter((id) => state.hidden.indexOf(id) < 0).length;
    // as the table shows them: pinned at the start, the others, pinned at the end; a column moves within its own group
    const rank = (id: string) => (state.pinned[id] === 'start' ? 0 : state.pinned[id] === 'end' ? 2 : 1);
    const listed = state.order.slice().sort((a, b) => rank(a) - rank(b));
    keepFocus(columnList, () => {
      columnList.textContent = '';
      listed.forEach((id, at) => {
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
        const before = at > 0 && rank(listed[at - 1]) === rank(id) ? listed[at - 1] : null;
        const after = at < listed.length - 1 && rank(listed[at + 1]) === rank(id) ? listed[at + 1] : null;
        // dragged, or moved with the arrow keys; without either, press one handle and then the one whose place it should take
        const grip = iconButton('grip', t.move(col.title, num(at + 1), num(listed.length)), 'move-' + id, 'pg-grip', { 'aria-pressed': picked === id ? 'true' : 'false' });
        grip.addEventListener('keydown', (e) => {
          const to = e.key === 'ArrowUp' ? before : e.key === 'ArrowDown' ? after : undefined;
          if (to === undefined) return;
          e.preventDefault();
          if (to !== null) placeAt(id, to);
        });
        grip.addEventListener('click', () => {
          const from = picked;
          picked = from === null || (from !== id && sideOf(from) !== sideOf(id)) ? id : null;
          if (from !== null && from !== id && picked === null) placeAt(from, id);
          else syncColumns();
        });
        const side = state.pinned[id];
        const pin = iconButton('pin', t.pin(col.title), 'pin-' + id, 'pg-pin-toggle', { 'aria-pressed': side ? 'true' : 'false' });
        pin.addEventListener('click', () => table.setColumnPinned(id, side ? null : 'start'));
        columnList.append(h('li', { 'data-pg-col': id, 'data-pg-side': side ?? '' }, h('label', null, box, h('span', null, col.title)), pin, grip));
      });
    });
  }

  /** A column dragged by its header, put just before or after the one it was dropped on. */
  function moveBeside(id: string, target: string, after: boolean): void {
    const order = table.getState().columns.order.filter((x) => x !== id);
    table.moveColumn(id, order.indexOf(target) + (after ? 1 : 0));
  }

  // ------------------------------------------------------------------ header
  let headKey = '';
  const pageBox = h('input', { type: 'checkbox', 'aria-label': t.selectPage, 'data-pg-key': 'select-page' });
  // the rows shown: one page in the table, every page shown so far under the cards
  const pickShown = () => {
    const view = table.view();
    if (view.selection.page === 'all') table.unselect(view.rows.map((r) => r.id));
    else table.selectPage();
  };
  on(pageBox, 'click', pickShown);
  on(shownBox, 'click', pickShown);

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
        const th = h('th', { scope: 'col', class: 'pg-select' }, pageBox);
        applyPin(th, pins.select);
        headRow.append(th);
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
        applyPin(th, pins.columns[x.id]);
        headRow.append(th);
        colgroup.append(h('col', x.width !== null ? { style: 'width:' + x.width + 'px' } : null));
      }
    });
    watchPins(view);
  }
  // the widths of pinned columns change with their content and with the page; measured again in the next frame
  const measure = () => measurePins(tableEl, headRow, scroll);
  let pinWatcher: ResizeObserver | null = null;
  function watchPins(view: View<Row>): void {
    pinWatcher?.disconnect();
    pinWatcher = null;
    if (!Observer || view.headers.every((x) => x.pin === null)) return;
    pinWatcher = new Observer(() => void later(measure));
    for (const cell of [scroll, ...Array.from(headRow.querySelectorAll('.pg-pin'))]) pinWatcher.observe(cell);
  }
  cleanups.push(() => pinWatcher?.disconnect());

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
    if (own) return own(labels[cell.id] ? { ...cell, text: valueText(cell.id, cell.text) } : cell, row); // a string is appended as text
    const col = columnById[cell.id];
    if (col.kind === 'bool' && cell.text !== '') return cell.text === 'true' ? t.yes : cell.text === 'false' ? t.no : cell.text;
    return labels[cell.id] ? valueText(cell.id, cell.text) : cell.text;
  }

  function drawRow(r: RowView<Row>, label: string | null, editable: Map<string, HeaderView>, old: Drawn | undefined): Drawn {
    const tr = old ? old.tr : part(h('tr', { 'data-pg-id': r.id }), 'row', 'pg-row');
    tr.textContent = '';
    let box: HTMLInputElement | null = null;
    let labelText = r.id;
    for (const c of r.cells) if (c.id === label) labelText = c.text || r.id;
    if (selectable) {
      box = h('input', { type: 'checkbox', 'aria-label': t.selectRow(labelText), 'data-pg-key': 'select-' + r.id });
      const id = r.id;
      box.addEventListener('click', () => (box && box.checked ? table.select([id]) : table.unselect([id])));
      const td = part(h('td', { class: 'pg-select' }, box), 'cell', 'pg-cell');
      applyPin(td, pins.select);
      tr.append(td);
    }
    for (const c of r.cells) {
      const col = columnById[c.id];
      const isLabel = c.id === label;
      const cell = part(h(isLabel ? 'th' : 'td', isLabel ? { scope: 'row' } : null), 'cell', 'pg-cell pg-align-' + col.align);
      applyPin(cell, pins.columns[c.id]);
      tr.append(cell);
      if (editor && editor.id === r.id && editor.column.id === c.id) {
        cell.classList.add('pg-editing');
        cell.append(editor.form);
        continue;
      }
      const content = cellContent(c, r.row);
      if (isLabel && options.onRowActivate) {
        const open = h('button', { type: 'button', class: 'pg-open', 'data-pg-key': 'open-' + r.id }, content);
        cell.append(open);
      } else cell.append(content);
      if (mayEdit(editable.get(c.id), r.row)) {
        cell.classList.add('pg-editable');
        cell.setAttribute('data-pg-cell', c.id);
        cell.append(iconButton('edit', t.edit(col.title, labelText), editKey(r.id, c.id), 'pg-edit'));
      }
    }
    return { tr, row: r.row, key: '', box };
  }

  function renderRows(view: View<Row>): void {
    // an editor whose row or column is gone is closed; what was typed in it goes with it
    if (editor && !(view.rows.some((r) => r.id === editor!.id) && view.headers.some((x) => x.id === editor!.column.id))) editor = null;
    const label = labelColumn(view.headers);
    const colsKey = JSON.stringify([view.headers.map((x) => [x.id, x.pin]), label]);
    const editable = new Map(view.headers.filter((x) => x.editable).map((x) => [x.id, x]));
    const active = doc.activeElement as HTMLElement | null;
    const focusedKey = active && tbody.contains(active) ? active.getAttribute('data-pg-key') : null;
    const next = new Map<string, Drawn>();
    const wanted: HTMLTableRowElement[] = [];
    for (const r of view.rows) {
      let d = drawn.get(r.id);
      const textKey = colsKey + r.cells.map((c) => c.text).join('\u0001');
      if (!d || d.row !== r.row || d.key !== textKey) {
        d = drawRow(r, label, editable, d);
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
    // a row drawn again takes the focus back, as the editor inside it must
    if (focusedKey && !tbody.contains(doc.activeElement)) focusKey(tbody, focusedKey);
  }

  if (options.onRowActivate) {
    const activate = options.onRowActivate;
    on(tbody, 'click', (e) => {
      const target = e.target as Element;
      const tr = target.closest ? target.closest('tr[data-pg-id]') : null;
      if (!tr) return;
      const inside = target.closest(INTERACTIVE);
      if (target.closest('.pg-editor') || (inside && !(inside as HTMLElement).classList.contains('pg-open'))) return;
      const view = table.view();
      const id = tr.getAttribute('data-pg-id');
      const r = view.rows.find((x) => x.id === id);
      if (r) activate(r);
    });
    // on a card only its heading opens it: the whole card is not one big tap target
    on(cardList, 'click', (e) => {
      const target = e.target as Element;
      const open = target.closest ? target.closest('.pg-open') : null;
      const li = open ? open.closest('li[data-pg-id]') : null;
      if (!li) return;
      const id = li.getAttribute('data-pg-id');
      const r = table.view().rows.find((x) => x.id === id);
      if (r) activate(r);
    });
  }

  // ------------------------------------------------------------------ editing
  interface Field {
    column: DefinedColumn;
    input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    /** What the input held when it opened: a field left alone is not saved. */
    initial: string;
  }
  interface CellEditor extends Field {
    id: string;
    row: Row;
    key: string; // of the cell's edit button, which takes the focus back
    form: HTMLFormElement;
    error: HTMLParagraphElement;
    buttons: HTMLButtonElement[];
    busy: boolean;
  }
  let editor: CellEditor | null = null;
  const editKey = (id: string, column: string) => 'edit:' + column + ':' + id;

  function mayEdit(header: HeaderView | undefined, row: Row): boolean {
    return editingOn && header !== undefined && header.editable && (!options.canEdit || !!options.canEdit(row, header.id));
  }

  /** What names a row: its label column's text, else its id. */
  function rowName(view: View<Row>, r: RowView<Row>): string {
    const label = labelColumn(view.headers);
    return r.cells.find((c) => c.id === label)?.text || r.id;
  }

  function makeField(column: DefinedColumn, value: unknown): Field {
    const text = inputText(column, value, marks);
    let input: Field['input'];
    const choices: [string, string][] | null = column.allowed
      ? column.allowed.map((v) => [v, valueText(column.id, v)])
      : column.kind === 'bool'
        ? [['true', t.yes], ['false', t.no]]
        : null;
    if (choices) {
      if (!column.required || text === '') choices.unshift(['', t.noValue]);
      if (!choices.some(([v]) => v === text)) choices.push([text, text]); // a value outside the list stays until it is changed
      input = h('select', null, ...choices.map(([v, words]) => h('option', { value: v }, words)));
    } else if (column.kind === 'text' && /[\r\n]/.test(text)) {
      input = h('textarea', { rows: '3' }); // a one-line field would drop the line breaks
    } else {
      input = h('input', { type: column.kind === 'date' ? 'date' : 'text', inputmode: column.kind === 'int' ? 'numeric' : column.kind === 'decimal' ? 'decimal' : null, autocomplete: 'off' });
    }
    input.value = text;
    part(input, 'input', 'pg-input');
    return { column, input, initial: input.value };
  }

  /** The new values of the fields that were changed, and the fields that hold something that cannot be read. */
  function changesOf(fields: Field[]): { changes: Record<string, string>; bad: Field[] } {
    const changes: Record<string, string> = {};
    const bad: Field[] = [];
    for (const f of fields) {
      if (f.input.value === f.initial) continue;
      const typed = typedText(f.column, f.input.value, marks);
      if (typed === null) bad.push(f);
      else changes[f.column.id] = typed;
    }
    return { changes, bad };
  }

  function problemText(column: DefinedColumn | undefined, problem: EditProblem): string {
    if (problem.code === 'save_failed' && problem.reason) return problem.reason; // the save function's own words
    return t.editError(problem.code, column ? column.kind : 'text', column ? example(column, marks) : '');
  }
  const unreadable = (column: DefinedColumn) => problemText(column, { column: column.id, code: 'bad_value', reason: '' });

  async function store(id: string, changes: Record<string, string>): Promise<EditResult> {
    try {
      return await table.edit(id, changes);
    } catch (e) {
      return { ok: false, changes: {}, problems: [{ column: '', code: 'save_failed', reason: e instanceof Error ? e.message : String(e) }] };
    }
  }

  /** Read out by a screen reader; the same words twice are told apart so they are read again. */
  function say(text: string): void {
    saidEl.textContent = saidEl.textContent === text ? text + '\u00a0' : text;
  }

  function stored(id: string, before: Row, result: EditResult): void {
    say(t.saved);
    if (!options.onEdit || Object.keys(result.changes).length === 0) return;
    const now = table.view().rows.find((r) => r.id === id);
    options.onEdit({ id, changes: result.changes, row: now ? now.row : before });
  }

  function invalid(input: Field['input'], error: HTMLElement, text: string): void {
    error.textContent = text;
    error.hidden = text === '';
    if (text === '') {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    } else {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', error.id);
    }
  }

  // ---- in a cell
  function redrawRows(ids: string[]): void {
    for (const id of ids) {
      const d = drawn.get(id);
      if (d) d.key = '';
    }
    if (current === 'table') renderRows(table.view());
  }

  function openEditor(id: string, column: string): void {
    if (editor?.busy) return;
    const view = table.view();
    const r = view.rows.find((x) => x.id === id);
    if (!r || !mayEdit(view.headers.find((x) => x.id === column), r.row)) return;
    const col = columnById[column];
    const field = makeField(col, r.cells.find((c) => c.id === column)!.value);
    field.input.setAttribute('aria-label', t.edit(col.title, rowName(view, r)));
    field.input.setAttribute('data-pg-key', 'editor-input');
    const error = h('p', { id: uid(), class: 'pg-edit-error', role: 'alert', hidden: '' });
    const save = iconButton('save', t.save, 'editor-save', 'pg-save', { type: 'submit' });
    const cancel = iconButton('cancel', t.cancel, 'editor-cancel', 'pg-cancel');
    const form = h('form', { class: 'pg-editor', novalidate: '' }, field.input, save, cancel, error);
    const next: CellEditor = { ...field, id, row: r.row, key: editKey(id, column), form, error, buttons: [save, cancel], busy: false };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void commitEditor(next);
    });
    cancel.addEventListener('click', () => closeEditor(true));
    form.addEventListener('keydown', (e) => {
      const k = e as KeyboardEvent;
      const tag = field.input.tagName;
      if (k.key === 'Escape') {
        k.preventDefault();
        k.stopPropagation();
        if (!next.busy) closeEditor(true);
      } else if (k.key === 'Enter' && k.target === field.input && (tag === 'SELECT' || (tag === 'TEXTAREA' && (k.ctrlKey || k.metaKey)))) {
        k.preventDefault(); // an input sends its form by itself
        void commitEditor(next);
      }
    });
    const before = editor?.id;
    editor = next;
    redrawRows(before === undefined ? [id] : [before, id]);
    field.input.focus();
    if (field.input.tagName === 'INPUT' && (field.input as HTMLInputElement).type === 'text') (field.input as HTMLInputElement).select();
  }

  async function commitEditor(e: CellEditor): Promise<void> {
    if (e.busy || editor !== e) return;
    const { changes, bad } = changesOf([e]);
    if (bad.length > 0) return showEditorError(e, unreadable(e.column));
    if (Object.keys(changes).length === 0) return closeEditor(true);
    setBusy(e, true);
    const result = await store(e.id, changes);
    setBusy(e, false);
    if (result.ok) {
      if (editor === e) closeEditor(true);
      return stored(e.id, e.row, result);
    }
    const text = problemText(e.column, result.problems[0]);
    if (editor === e) showEditorError(e, text);
    else say(text); // the editor closed while the change was being saved
  }

  function setBusy(e: CellEditor, busy: boolean): void {
    e.busy = busy;
    e.form.setAttribute('aria-busy', String(busy));
    for (const b of e.buttons) {
      if (busy) b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
    }
    if (e.input.tagName !== 'SELECT') (e.input as HTMLInputElement).readOnly = busy;
  }

  function showEditorError(e: CellEditor, text: string): void {
    invalid(e.input, e.error, text);
    e.input.focus();
  }

  function closeEditor(refocus: boolean): void {
    const e = editor;
    if (!e) return;
    editor = null;
    redrawRows([e.id]);
    if (refocus) focusKey(tbody, e.key);
  }

  if (editingOn) {
    const cellOf = (target: Element): [string, string] | null => {
      const cell = target.closest('[data-pg-cell]');
      const tr = cell?.closest('tr[data-pg-id]');
      return cell && tr ? [tr.getAttribute('data-pg-id')!, cell.getAttribute('data-pg-cell')!] : null;
    };
    on(tbody, 'click', (e) => {
      const target = e.target as Element;
      const at = target.closest('.pg-edit') ? cellOf(target) : null;
      if (at) openEditor(at[0], at[1]);
    });
    // with rows that open on a click, a double click would open the row first
    if (!options.onRowActivate) {
      on(tbody, 'dblclick', (e) => {
        const target = e.target as Element;
        const at = target.closest(INTERACTIVE) || target.closest('.pg-editor') ? null : cellOf(target);
        if (at) openEditor(at[0], at[1]);
      });
    }
  }

  // ---- on a card: every field it can change, in a sheet
  function openRowSheet(id: string, from: HTMLElement): void {
    const view = table.view();
    const r = view.rows.find((x) => x.id === id);
    if (!r || !editSheet) return;
    editSheet.title.textContent = t.editRow(rowName(view, r));
    const fields = view.headers
      .filter((x) => mayEdit(x, r.row))
      .map((x) => {
        const field = makeField(columnById[x.id], r.cells.find((c) => c.id === x.id)!.value);
        const fieldId = uid();
        field.input.id = fieldId;
        field.input.setAttribute('data-pg-key', 'field-' + x.id);
        const error = h('p', { id: uid(), class: 'pg-edit-error', hidden: '' });
        return { ...field, error, box: h('div', { class: 'pg-field' }, h('label', { for: fieldId }, field.column.title), field.input, error) };
      });
    const general = h('p', { class: 'pg-edit-error', role: 'alert', hidden: '' });
    const save = part(h('button', { type: 'submit', 'data-pg-key': 'edit-apply' }, t.save), 'button', 'pg-button pg-primary');
    const cancel = button(t.cancel, 'edit-cancel');
    const form = h('form', { class: 'pg-sheet-form', novalidate: '' }, general, ...fields.map((f) => f.box), h('div', { class: 'pg-filter-actions' }, save, cancel));
    const dialog = editSheet.dialog;
    const open = () => dialog.hasAttribute('open') && form.isConnected;
    let busy = false;
    cancel.addEventListener('click', () => closeSheet(dialog));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      for (const f of fields) invalid(f.input, f.error, '');
      general.hidden = true;
      const { changes, bad } = changesOf(fields);
      if (bad.length > 0) {
        for (const f of fields) if (bad.indexOf(f) >= 0) invalid(f.input, f.error, unreadable(f.column));
        return bad[0].input.focus();
      }
      if (Object.keys(changes).length === 0) return closeSheet(dialog);
      busy = true;
      save.setAttribute('aria-disabled', 'true');
      form.setAttribute('aria-busy', 'true');
      const result = await store(id, changes);
      busy = false;
      save.removeAttribute('aria-disabled');
      form.removeAttribute('aria-busy');
      if (result.ok) {
        if (open()) closeSheet(dialog);
        return stored(id, r.row, result);
      }
      if (!open()) return say(problemText(undefined, result.problems[0]));
      // each problem by its field, what has no field at the top
      let first: HTMLElement | null = null;
      for (const p of result.problems) {
        const f = fields.find((x) => x.column.id === p.column);
        if (f) {
          invalid(f.input, f.error, problemText(f.column, p));
          first ??= f.input;
        } else {
          general.textContent = problemText(undefined, p);
          general.hidden = false;
        }
      }
      (first ?? save).focus();
    });
    editSheet.body.textContent = '';
    editSheet.body.append(form);
    openSheet(dialog, from);
  }
  if (editingOn) {
    on(cardList, 'click', (e) => {
      const b = (e.target as Element).closest('.pg-card-edit') as HTMLElement | null;
      const li = b?.closest('li[data-pg-id]');
      if (b && li) openRowSheet(li.getAttribute('data-pg-id')!, b);
    });
  }

  // ------------------------------------------------------------------ cards
  interface Places {
    heading: string[];
    body: string[];
    more: string[];
  }
  /**
   * Where each shown column goes on a card, by its priority: 1 the heading (the first priority 1 column, any others after it
   * on the same line; with none, the first column shown), 2 a label and value list, 3 inside a "More" disclosure. A column
   * with no priority is 2 for the first three such columns shown after the heading, and 3 for the rest.
   */
  function cardPlaces(headers: HeaderView[]): Places {
    const heading = headers.filter((x) => columnById[x.id].priority === 1).map((x) => x.id);
    if (heading.length === 0 && headers.length > 0) heading.push(headers[0].id);
    const body: string[] = [];
    const more: string[] = [];
    let unset = 0;
    for (const x of headers) {
      if (heading.indexOf(x.id) >= 0) continue;
      const p = columnById[x.id].priority;
      if (p === 2 || (p === undefined && unset++ < 3)) body.push(x.id);
      else more.push(x.id);
    }
    return { heading, body, more };
  }

  interface Card {
    li: HTMLLIElement;
    row: Row;
    key: string;
    box: HTMLInputElement | null;
  }
  let cards = new Map<string, Card>();

  /** A label and value list; an empty value is left out, and so is a list with nothing in it. */
  function fieldList(ids: string[], r: RowView<Row>): HTMLDListElement | null {
    const dl = h('dl', { class: 'pg-card-fields' });
    for (const id of ids) {
      const c = r.cells.find((x) => x.id === id);
      if (!c || (c.text === '' && !render[id])) continue;
      const col = columnById[id];
      dl.append(h('div', { class: 'pg-card-field pg-align-' + col.align }, h('dt', null, col.title), h('dd', null, cellContent(c, r.row))));
    }
    return dl.childNodes.length > 0 ? dl : null;
  }

  function drawCard(r: RowView<Row>, places: Places, headers: HeaderView[], old: Card | undefined): Card {
    const li = old ? old.li : h('li', { class: 'pg-card-item', 'data-pg-id': r.id });
    li.textContent = '';
    const titleId = uid();
    // tabindex -1: after Show more the first new card takes the focus, so a keyboard or screen reader user goes on from there
    const article = part(h('article', { 'aria-labelledby': titleId, tabindex: '-1' }), 'card', 'pg-card');
    const title = h(headingTag, { id: titleId, class: 'pg-card-title' });
    let labelText = '';
    const bits: (Node | string)[] = [];
    for (const id of places.heading) {
      const c = r.cells.find((x) => x.id === id);
      if (!c || (c.text === '' && !render[id])) continue;
      if (labelText === '') labelText = c.text;
      if (bits.length > 0) bits.push(' · ');
      bits.push(cellContent(c, r.row));
    }
    if (labelText === '') labelText = r.id;
    if (bits.length === 0) bits.push(r.id);
    if (options.onRowActivate) title.append(h('button', { type: 'button', class: 'pg-open', 'data-pg-key': 'open-' + r.id }, ...bits));
    else title.append(...bits);
    article.append(title);
    let box: HTMLInputElement | null = null;
    if (selectable) {
      const b = h('input', { type: 'checkbox', 'aria-label': t.selectRow(labelText), 'data-pg-key': 'select-' + r.id });
      const id = r.id;
      b.addEventListener('click', () => (b.checked ? table.select([id]) : table.unselect([id])));
      article.append(h('label', { class: 'pg-card-select' }, b));
      box = b;
    }
    if (headers.some((x) => mayEdit(x, r.row))) {
      article.classList.add('pg-card-editable');
      article.append(iconButton('edit', t.editRow(labelText), 'edit-card:' + r.id, 'pg-card-edit'));
    }
    const main = fieldList(places.body, r);
    if (main) article.append(main);
    const extra = fieldList(places.more, r);
    if (extra) article.append(h('details', { class: 'pg-card-more' }, h('summary', { 'data-pg-key': 'more-' + r.id }, t.more, sr(', ' + labelText)), extra));
    li.append(article);
    return { li, row: r.row, key: '', box };
  }

  function renderCards(view: View<Row>): void {
    const places = cardPlaces(view.headers);
    const placesKey = JSON.stringify(places);
    const next = new Map<string, Card>();
    const wanted: HTMLLIElement[] = [];
    view.rows.forEach((r, i) => {
      let d = cards.get(r.id);
      const textKey = placesKey + r.cells.map((c) => c.text).join('\u0001');
      if (!d || d.row !== r.row || d.key !== textKey) {
        d = drawCard(r, places, view.headers, d);
        d.key = textKey;
        d.row = r.row;
      }
      if (d.box) d.box.checked = r.selected;
      d.li.classList.toggle('pg-selected', r.selected);
      // a screen reader then says "card 21 of 133", not "of 40"
      d.li.setAttribute('aria-setsize', String(view.total));
      d.li.setAttribute('aria-posinset', String(view.from + i));
      next.set(r.id, d);
      wanted.push(d.li);
    });
    // move only what is out of place, so a focused check box or an open "More" keeps its state
    wanted.forEach((li, i) => {
      if (cardList.children[i] !== li) cardList.insertBefore(li, cardList.children[i] ?? null);
    });
    while (cardList.children.length > wanted.length) (cardList.lastElementChild as Element).remove();
    cards = next;
    cardList.hidden = view.rows.length === 0;
    cardsEmpty.hidden = !(view.rows.length === 0 && view.status !== 'loading');
  }

  // Show more: the core adds the next page under the cards already shown, and the first new card takes the focus once drawn.
  let focusCard: number | null = null;
  on(moreButton, 'click', () => {
    if (moreButton.getAttribute('aria-disabled') === 'true') return;
    focusCard = table.view().rows.length; // set first: local rows are drawn during loadMore()
    if (!table.loadMore()) focusCard = null;
  });
  function renderMore(view: View<Row>): void {
    moreButton.hidden = view.paging !== 'more' || view.status === 'error' || view.to >= view.total;
    if (view.status === 'loading') moreButton.setAttribute('aria-disabled', 'true');
    else moreButton.removeAttribute('aria-disabled');
    if (view.status === 'error') focusCard = null;
    if (focusCard === null || view.status === 'loading') return;
    const at = focusCard;
    focusCard = null;
    const li = current === 'cards' ? cardList.children[at] : null;
    const article = li ? (li.querySelector('article') as HTMLElement | null) : null;
    if (article) article.focus();
  }

  function renderSortNow(view: View<Row>): void {
    const first = view.headers.find((x) => x.sortIndex === 1);
    sortNow.textContent = '';
    if (first) sortNow.append(': ' + first.title + ' ', h('span', { 'aria-hidden': 'true' }, first.sort === 'desc' ? '↓' : '↑'), sr(', ' + (first.sort === 'desc' ? t.sortedDesc : t.sortedAsc)));
  }

  // The sort sheet: one column and its order, or the definition's own order. Nothing changes until Apply.
  function writeSortSheet(): void {
    const view = table.view();
    sortColumn.textContent = '';
    sortColumn.append(h('option', { value: '' }, t.defaultOrder));
    for (const x of view.headers) if (x.sortable) sortColumn.append(h('option', { value: x.id }, x.title));
    const first = table.getState().sort.split(',')[0];
    const desc = first.charAt(0) === '-';
    const col = desc ? first.slice(1) : first;
    const known = col !== '' && view.headers.some((x) => x.id === col && x.sortable);
    sortColumn.value = known ? col : '';
    sortOrder.value = known ? (desc ? 'desc' : 'asc') : spec.sort.default.length > 0 && spec.sort.default[0].desc ? 'desc' : 'asc';
    sortOrder.disabled = !known;
  }
  on(sortColumn, 'change', () => (sortOrder.disabled = sortColumn.value === ''));
  on(sortButton, 'click', () => {
    writeSortSheet();
    openSheet(sortSheet.dialog, sortButton);
  });
  on(sortCancel, 'click', () => closeSheet(sortSheet.dialog));
  on(sortForm, 'submit', (e) => {
    e.preventDefault();
    const params = new URLSearchParams(table.toQuery());
    params.delete('sort');
    params.delete('page');
    if (sortColumn.value !== '') params.set('sort', (sortOrder.value === 'desc' ? '-' : '') + sortColumn.value);
    table.fromQuery(params.toString());
    closeSheet(sortSheet.dialog);
  });
  on(filterButton, 'click', () => openSheet(filterSheet.dialog, filterButton));

  // ------------------------------------------------------------------ selection bar, status, pager
  function renderSelection(view: View<Row>): void {
    for (const box of [pageBox, shownBox]) {
      box.checked = view.selection.page === 'all';
      box.indeterminate = view.selection.page === 'some';
      box.disabled = view.rows.length === 0;
    }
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
    // under 'more' paging every row from the first is shown, so the line counts them: "40 of 133"
    let text = view.total === 0 ? t.empty : view.paging === 'more' && view.from === 1 ? t.shownOf(num(view.to), num(view.total)) : t.shown(num(view.from), num(view.to), num(view.total));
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
  let typing: string | undefined; // the parameter typed in for the last entry: more typing in it replaces that entry
  const own = new Set<string>(['sort', 'page', 'per_page', ...spec.filters.map((f) => f.name)]);
  if (spec.search) own.add(spec.search.name);
  function withoutTable(params: URLSearchParams): URLSearchParams {
    const out = new URLSearchParams();
    params.forEach((v, k) => {
      if (!own.has(k)) out.append(k, v);
    });
    return out;
  }
  /** This page's address with the table's query in it, other parameters kept. */
  function addressFor(q: string): string {
    if (!win) return '?' + q;
    const rest = withoutTable(new URLSearchParams(win.location.search)).toString();
    const both = [rest, q].filter((x) => x !== '').join('&');
    return pagePath(win) + (both ? '?' + both : '') + win.location.hash;
  }
  function writeAddress(): void {
    if (!win) return;
    const q = table.toQuery();
    if (q === lastQuery) return;
    const before = lastQuery;
    lastQuery = q;
    if (popping) return;
    // a change adds an entry, so Back undoes it; typing on in the same field replaces it, so typing adds one entry
    const rest = (query: string, name: string) => {
      const p = new URLSearchParams(query);
      const value = p.getAll(name).join();
      p.delete(name);
      p.delete('page');
      return [value, p.toString()];
    };
    const typed = typedNames.find((name) => {
      const [was, now] = [rest(before, name), rest(q, name)];
      return was[0] !== now[0] && was[1] === now[1];
    });
    const replace = typed !== undefined && typed === typing;
    typing = typed;
    const url = addressFor(q);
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

  // ------------------------------------------------------------------ layout: table or cards
  let current: Layout = forced ?? 'table';
  let laidOut = false;
  /** The layout for a width. Once laid out, the table needs 16 px less to turn into cards, so a scroll bar that comes or goes
   *  when the layout changes cannot flip it back and forth. A width of 0 (not on screen) changes nothing. */
  function fits(width: number): Layout {
    if (forced) return forced;
    if (cardBelow === 0 || !(width > 0)) return current;
    return width < cardBelow - (current === 'table' && laidOut ? 16 : 0) ? 'cards' : 'table';
  }
  function applyLayout(next: Layout): void {
    current = next;
    const cardsOn = next === 'cards';
    element.setAttribute('data-pg-layout', next);
    scroll.hidden = cardsOn;
    cardsBox.hidden = !cardsOn;
    filterBox.hidden = cardsOn;
    columnBox.hidden = cardsOn;
    if (cardsOn) for (const box of [filterBox, columnBox]) closeMenu(box, false);
    sortButton.hidden = filterButton.hidden = shownLabel.hidden = !cardsOn;
    sizeBox.hidden = cardsOn;
    if (filtersOn) (cardsOn ? filterSheet.body : filterBox).append(filterForm); // one form, in the menu or in the sheet
    if (!cardsOn) {
      closeSheet(sortSheet.dialog);
      closeSheet(filterSheet.dialog);
    }
    // the other layout's rows are dropped, and drawn afresh when it comes back
    editor = null;
    if (cardsOn) {
      tbody.textContent = '';
      drawn = new Map();
    } else {
      cardList.textContent = '';
      cards = new Map();
    }
  }
  function byKey(key: string): HTMLElement | null {
    for (const el of Array.from(element.querySelectorAll('[data-pg-key]'))) if (el.getAttribute('data-pg-key') === key && el.closest('[hidden]') === null) return el as HTMLElement;
    return null;
  }
  /** Switches the layout and keeps the search, filters, sort and selection; the core moves to 'more' paging under cards. */
  function switchTo(next: Layout): void {
    if (next === current) return;
    const active = doc.activeElement as HTMLElement | null;
    const inside = active !== null && element.contains(active);
    const key = inside && active ? active.getAttribute('data-pg-key') : null;
    applyLayout(next);
    if (!cardsOff) table.setPagingMode(next === 'cards' ? 'more' : 'pages');
    draw(table.view());
    // the focus goes to the same control in the other layout (a row's check box or open button), else to the bar
    const now = doc.activeElement as HTMLElement | null;
    if (inside && (now === null || !element.contains(now) || now.closest('[hidden]') !== null)) {
      const again = (key ? byKey(key) : null) ?? byKey(next === 'cards' && sortable ? 'sort-sheet' : 'search');
      if (again) again.focus();
    }
  }
  current = fits(element.getBoundingClientRect().width);
  applyLayout(current);
  laidOut = true;
  if (!cardsOff) table.setPagingMode(current === 'cards' ? 'more' : 'pages');
  if (win && !forced && cardBelow > 0 && Observer) {
    // The container's width, not the screen's, so a table in a narrow side panel gets cards too. Only a change of width counts,
    // and the switch waits for the next frame: changing the layout inside the observer's callback changes the element's height,
    // which browsers report as a "ResizeObserver loop" error.
    let width = -1;
    let frame: number | null = null;
    const observer = new Observer((entries) => {
      const last = entries[entries.length - 1];
      if (!last || last.contentRect.width === width) return;
      width = last.contentRect.width;
      if (frame === null)
        frame = later(() => {
          frame = null;
          switchTo(fits(width));
        });
    });
    observer.observe(element);
    cleanups.push(() => {
      observer.disconnect();
      if (frame !== null) (typeof win.cancelAnimationFrame === 'function' ? win.cancelAnimationFrame(frame) : win.clearTimeout(frame));
    });
  }

  // ------------------------------------------------------------------ endless scrolling
  // The next cards load when Show more comes near the screen. It is watched anew after each draw, so a list that is still too
  // short to fill the screen keeps loading.
  const Watcher = win && typeof win.IntersectionObserver === 'function' ? win.IntersectionObserver : undefined;
  const watcher =
    options.endless && Watcher
      ? new Watcher(
          (entries) => {
            if (entries.some((x) => x.isIntersecting) && current === 'cards' && !moreButton.hidden && moreButton.getAttribute('aria-disabled') !== 'true') table.loadMore();
          },
          { rootMargin: '0px 0px 400px 0px' },
        )
      : null;
  cleanups.push(() => watcher?.disconnect());

  // ------------------------------------------------------------------ draw
  let layoutKey = '';
  function draw(view: View<Row>): void {
    pins = pinPlaces(view.headers, selectable);
    if (current === 'cards') renderCards(view);
    else {
      renderHead(view);
      renderRows(view);
      if (view.headers.some((x) => x.pin !== null)) measure();
      else tableEl.classList.remove('pg-unpinned');
    }
    const busy = view.status === 'loading';
    tableEl.setAttribute('aria-busy', busy ? 'true' : 'false');
    cardList.setAttribute('aria-busy', busy ? 'true' : 'false');
    element.classList.toggle('pg-busy', busy);
    errorBox.hidden = view.status !== 'error';
    if (plainLink && view.status === 'error') {
      const q = table.toQuery();
      plainLink.setAttribute('href', typeof options.fallbackLink === 'function' ? options.fallbackLink(q) : addressFor(q));
    }
    statusEl.textContent = statusText(view);
    renderSelection(view);
    renderPager(view);
    renderMore(view);
    renderSortNow(view);
    if (sizes.indexOf(view.perPage) >= 0) sizeSelect.value = String(view.perPage);
    if (doc.activeElement !== searchInput && searchInput.value !== view.search) searchInput.value = view.search;
    if (filtersOn) syncFilters(view);
    const lk = JSON.stringify(table.getState().columns);
    if (columnsOn && lk !== layoutKey) {
      layoutKey = lk;
      syncColumns();
    }
    if (options.syncUrl) writeAddress();
    if (watcher) {
      watcher.unobserve(moreButton);
      if (current === 'cards') watcher.observe(moreButton);
    }
  }

  if (dragOn) cleanups.push(dragHeaders(headRow, element, moveBeside));
  if (columnsOn) cleanups.push(dragRows(columnList, element, placeAt));
  const unsubscribe = table.subscribe(draw);
  cleanups.push(unsubscribe);
  draw(table.view());

  return {
    table,
    element,
    layout: () => current,
    redraw() {
      for (const d of drawn.values()) d.key = '';
      for (const c of cards.values()) c.key = '';
      draw(table.view());
    },
    destroy() {
      for (const fn of cleanups.splice(0)) fn();
      element.textContent = '';
      element.classList.remove('pg', 'pg-root', 'pg-busy', 'pg-drag', 'pg-dragging');
      element.removeAttribute('data-pg-layout');
    },
  };
}
