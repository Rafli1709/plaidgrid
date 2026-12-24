// SPDX-License-Identifier: MIT
// createTable(): keeps the state and answers one question, what should the screen show now. It never touches the screen, the
// network or files: a remote source's load function does the fetching.

import type {
  Change,
  CsvOptions,
  DefinedColumn,
  DefinedTable,
  EditResult,
  ExportData,
  HeaderView,
  Kind,
  LocalSource,
  PagingMode,
  Pin,
  Problem,
  QueryInput,
  QueryState,
  RemoteSource,
  RowView,
  SavedState,
  ServerResponse,
  SortItem,
  Source,
  Status,
  TableSpec,
  View,
} from './types.ts';
import { defineTable, sortText } from './define.ts';
import { PAGE_MAX, readFilter, readPage, readPerPage, readQuery, readSearch, sameSort, writeQuery } from './query.ts';
import { comparator, fullSort, isEmpty, matcher, textCompare } from './rows.ts';
import type { Reader, TextCompare } from './rows.ts';
import { pageCount, pageWindow } from './paging.ts';
import { makeFormatter, rawText } from './format.ts';
import type { Formatter } from './format.ts';
import { csvText } from './csv.ts';
import { readEdit } from './edit.ts';
import { boolValue, dateText, numberText } from './values.ts';

export function localRows<Row>(rows: readonly Row[]): LocalSource<Row> {
  if (!Array.isArray(rows)) throw new TypeError('localRows needs an array of rows');
  return Object.freeze({ kind: 'local' as const, rows });
}

export function remoteRows<Row>(options: { load: RemoteSource<Row>['load'] }): RemoteSource<Row> {
  if (typeof options !== 'object' || options === null || typeof options.load !== 'function') throw new TypeError('remoteRows needs { load: (query, signal) => Promise }');
  return Object.freeze({ kind: 'remote' as const, load: options.load });
}

export interface TableOptions<Row> {
  spec: DefinedTable | TableSpec;
  source: Source<Row>;
  locale?: string;
  read?: Partial<Record<string, (row: Row) => unknown>>;
  paging?: PagingMode;
  memoryLimit?: number;
  /** A starting state, as toQuery() wrote it (for example location.search). */
  query?: QueryInput;
  /** Server rows only: the server's answer for the starting state, already on the page (a table PHP printed). The table shows
   *  it at once and asks the server for nothing until the state changes. */
  answer?: ServerResponse<Row>;
  /** Stores a change to the columns the definition marks editable. Server rows need it; with local rows the table also keeps
   *  the new value itself. Throw to refuse: the message is shown. It may give back more of the row (or all of it), such as
   *  a time the server set. */
  save?: (change: Change<Row>) => unknown;
}

export interface Table<Row> {
  readonly spec: DefinedTable;
  /** The locale the cells are formatted with, as given. */
  readonly locale: string | undefined;
  setSearch(text: string): void;
  sortBy(columnId: string, options?: { add?: boolean }): void;
  setFilter(name: string, value: string | number | boolean | readonly (string | number)[] | null): void;
  clearFilter(name: string): void;
  clearFilters(): void;
  goToPage(n: number): void;
  setPageSize(n: number): void;
  setPagingMode(mode: PagingMode): void;
  loadMore(): boolean;
  select(ids: readonly (string | number)[]): void;
  unselect(ids: readonly (string | number)[]): void;
  selectPage(): void;
  selectAllMatching(): void;
  clearSelection(): void;
  isSelected(id: string | number): boolean;
  /** For an action on the server: the ids picked one by one, or all matching rows except some ids. */
  getSelection(): { allMatching: boolean; ids: string[]; except: string[]; query: string };
  setColumnHidden(id: string, hidden: boolean): void;
  moveColumn(id: string, toIndex: number): void;
  setColumnWidth(id: string, px: number): void;
  /** Keeps a column at the start or the end while the table scrolls sideways; null lets it scroll again. */
  setColumnPinned(id: string, pin: Pin | null): void;
  /** Checks new values, saves them, and shows them in the row, which stays where it is until the next search, filter or sort.
   *  A wrong value is never thrown: nothing is saved and `problems` says why. */
  edit(id: string | number, changes: Record<string, unknown>): Promise<EditResult>;
  /** The visible columns and the raw values of the page's rows or every matching row. */
  exportData(options: { rows: 'page' | 'matching' }): Promise<ExportData>;
  getState(): SavedState;
  setState(state: SavedState | Record<string, unknown>): void;
  toQuery(): string;
  fromQuery(text: QueryInput): void;
  view(): View<Row>;
  subscribe(listener: (view: View<Row>) => void): () => void;
  refresh(): void;
  /** Resolves with the view once no load is running (right away for local rows). */
  settled(): Promise<View<Row>>;
  exportCsv(options: CsvOptions): Promise<string>;
  destroy(): void;
}

interface Layout {
  order: string[];
  hidden: Record<string, boolean>;
  widths: Record<string, number>;
  pinned: Record<string, Pin>;
}

interface RemoteData<Row> {
  key: string; // the query on page 1: the rows of 'more' mode belong to it
  pages: Map<number, Row[]>;
  first: number; // the pages shown, first to last (old rows stay while a new load runs or after it fails)
  last: number;
  total: number;
  ignored: Problem[];
}

const KNOWN_CODES = ['bad_value', 'not_allowed', 'too_long', 'too_many', 'bad_sort', 'bad_page', 'bad_per_page', 'per_page_capped', 'too_many_rows'];

export function createTable<Row>(options: TableOptions<Row>): Table<Row> {
  const spec = defineTable(options.spec);
  const source = options.source;
  if (typeof source !== 'object' || source === null || (source.kind !== 'local' && source.kind !== 'remote')) throw new TypeError('source must be localRows(rows) or remoteRows({ load })');
  const locale = options.locale;
  const getters = options.read ?? {};
  const read: Reader<Row> = (row, id) => {
    const get = getters[id];
    return get ? get(row) : (row as Record<string, unknown> | null | undefined)?.[id];
  };
  const memoryLimit = options.memoryLimit ?? 20000;
  const compareText: TextCompare = textCompare(locale);
  const columns: Record<string, DefinedColumn> = {};
  const formatters: Record<string, Formatter> = {};
  for (const c of spec.columns) {
    columns[c.id] = c;
    formatters[c.id] = makeFormatter(c, locale);
  }

  let state: QueryState = { search: '', filters: {}, sort: null, page: 1, perPage: spec.paging.size };
  let mode: PagingMode = options.paging === 'more' ? 'more' : 'pages';
  let problems: Problem[] = [];
  const layout: Layout = {
    order: spec.columns.map((c) => c.id),
    hidden: {},
    widths: {},
    pinned: {},
  };
  for (const c of spec.columns) {
    if (c.hidden) layout.hidden[c.id] = true;
    if (c.width !== undefined) layout.widths[c.id] = c.width;
    if (c.pin !== undefined) layout.pinned[c.id] = c.pin;
  }
  const save = options.save;
  const canSave = source.kind === 'local' || save !== undefined;
  // Edited local rows, by the row they replace: the caller's rows are not changed, and a new row from the caller wins.
  const edited = new WeakMap<object, Row>();
  let anyEdited = false;
  const saving = new Map<string, Promise<unknown>>(); // changes to one row are saved one after another
  const picked = new Set<string>();
  const except = new Set<string>();
  let allMatching = false;
  const listeners = new Set<(view: View<Row>) => void>();
  let destroyed = false;

  if (options.query !== undefined) {
    const r = readQuery(spec, options.query);
    state = r.state;
    problems = r.problems;
  }

  // ------------------------------------------------------------------ local rows
  let cacheKey: string | null = null;
  let cacheRows: Row[] = [];
  function matchingLocal(): Row[] {
    const local = source as LocalSource<Row>;
    const key = JSON.stringify([state.search, state.filters, state.sort]);
    if (key !== cacheKey) {
      const test = matcher(spec, state, read);
      const all = anyEdited ? local.rows.map(latest) : local.rows;
      const found = all.filter(test);
      found.sort(comparator(spec, fullSort(spec, state.sort), read, compareText));
      cacheRows = found;
      cacheKey = key;
    }
    return cacheRows;
  }

  function latest(row: Row): Row {
    return edited.get(row as object) ?? row;
  }

  // ------------------------------------------------------------------ remote rows
  let status: Status = source.kind === 'remote' ? 'loading' : 'ready';
  let error: string | undefined;
  let data: RemoteData<Row> = { key: '', pages: new Map(), first: 1, last: 0, total: 0, ignored: [] };
  let loadNumber = 0;
  let controller: AbortController | undefined;
  let running: Promise<void> | null = null;
  let idleWaiters: (() => void)[] = [];

  function dataKey(): string {
    return writeQuery(spec, { ...state, page: 1 });
  }

  function pageQuery(page: number, perPage: number): string {
    return writeQuery(spec, { ...state, page, perPage });
  }

  async function fetchPage(number: number, page: number, perPage: number, signal: AbortSignal | undefined): Promise<ServerResponse<Row> | null> {
    const answer = await (source as RemoteSource<Row>).load(pageQuery(page, perPage), signal);
    if (number !== loadNumber || destroyed) return null; // a late answer: a newer request was made since
    checkResponse(answer);
    return answer;
  }

  function startLoad(): void {
    if (source.kind !== 'remote' || destroyed) return;
    loadNumber++;
    const number = loadNumber;
    if (controller) controller.abort();
    controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const signal = controller ? controller.signal : undefined;
    status = 'loading';
    error = undefined;
    const run = (async () => {
      const key = dataKey();
      const keep = key === data.key && mode === 'more' ? data.pages : new Map<number, Row[]>();
      const wanted = mode === 'more' ? range(1, state.page) : [state.page];
      let answer: ServerResponse<Row> | null = null;
      for (const page of wanted) {
        if (keep.has(page) && page !== state.page) continue;
        answer = await fetchPage(number, page, state.perPage, signal);
        if (answer === null) return;
        keep.set(page, answer.rows);
        const pages = pageCount(answer.total, answer.perPage);
        if (answer.page > pages && answer.total > 0) {
          // The page lies past the end: ask once more for the last page.
          state.page = pages;
          answer = await fetchPage(number, pages, state.perPage, signal);
          if (answer === null) return;
          keep.set(pages, answer.rows);
          break;
        }
      }
      if (answer !== null) {
        state.page = Math.min(Math.max(1, answer.page), PAGE_MAX);
        state.perPage = answer.perPage;
        data = { key, pages: keep, first: 1, last: 0, total: answer.total, ignored: serverProblems(answer) };
      } else {
        data = { key, pages: keep, first: 1, last: 0, total: data.total, ignored: data.ignored };
      }
      data.first = mode === 'more' ? 1 : state.page;
      data.last = state.page;
      for (const page of Array.from(keep.keys())) if (page > state.page || (mode === 'pages' && page !== state.page)) keep.delete(page);
      status = 'ready';
    })().catch((e: unknown) => {
      if (number !== loadNumber || destroyed) return;
      if (isAbort(e)) return;
      status = 'error';
      error = e instanceof Error ? e.message : String(e);
    });
    const tracked = run.then(() => {
      if (number === loadNumber) {
        running = null;
        notify();
        const waiters = idleWaiters;
        idleWaiters = [];
        for (const w of waiters) w();
      }
    });
    running = tracked;
    notify();
  }

  function remoteRowsShown(): Row[] {
    const out: Row[] = [];
    for (let p = data.first; p <= data.last; p++) {
      const rows = data.pages.get(p);
      if (rows) for (const r of rows) out.push(r);
    }
    return out;
  }

  // ------------------------------------------------------------------ the view
  let viewCache: View<Row> | null = null;

  /** The columns shown, in the order on screen: pinned at the start, then the others, then pinned at the end. */
  function visibleColumns(): DefinedColumn[] {
    const rank = (id: string) => (layout.pinned[id] === 'start' ? 0 : layout.pinned[id] === 'end' ? 2 : 1);
    return layout.order
      .filter((id) => !layout.hidden[id])
      .sort((a, b) => rank(a) - rank(b))
      .map((id) => columns[id]);
  }

  function rowId(row: Row): string {
    const v = read(row, spec.rowId);
    return v === null || v === undefined ? '' : String(v);
  }

  function isSelectedId(id: string): boolean {
    return allMatching ? !except.has(id) : picked.has(id);
  }

  function buildView(): View<Row> {
    let shown: Row[];
    let total: number;
    const extra: Problem[] = [];
    if (source.kind === 'local') {
      const all = matchingLocal();
      total = all.length;
      const pages = pageCount(total, state.perPage);
      if (state.page > pages) state.page = pages;
      const start = mode === 'more' ? 0 : (state.page - 1) * state.perPage;
      shown = all.slice(start, state.page * state.perPage);
      if (source.rows.length > memoryLimit) extra.push({ param: 'source', code: 'too_many_rows', reason: 'more than ' + memoryLimit + ' rows in memory: use server data' });
    } else {
      shown = remoteRowsShown();
      total = data.total;
      for (const p of data.ignored) if (!problems.some((q) => q.param === p.param && q.code === p.code)) extra.push(p);
    }
    const pages = pageCount(total, state.perPage);
    const cols = visibleColumns();
    const sortUsed = state.sort ?? spec.sort.default;
    const headers: HeaderView[] = cols.map((c) => {
      const at = sortUsed.findIndex((s) => s.column === c.id);
      return {
        id: c.id,
        title: c.title,
        align: c.align,
        sort: at < 0 ? null : sortUsed[at].desc ? 'desc' : 'asc',
        sortIndex: at < 0 ? null : at + 1,
        sortable: c.sortable,
        kind: c.kind,
        width: layout.widths[c.id] ?? null,
        priority: c.priority ?? 2,
        pin: layout.pinned[c.id] ?? null,
        editable: c.editable && canSave,
      };
    });
    let onPage = 0;
    const rows: RowView<Row>[] = shown.map((row) => {
      const id = rowId(row);
      const selected = isSelectedId(id);
      if (selected) onPage++;
      return {
        id,
        row,
        selected,
        cells: cols.map((c) => {
          const value = read(row, c.id);
          return { id: c.id, value, text: formatters[c.id](value) };
        }),
      };
    });
    const firstPage = source.kind === 'remote' ? data.first : mode === 'more' ? 1 : state.page;
    const firstShown = (firstPage - 1) * state.perPage + 1;
    const view: View<Row> = {
      status,
      headers,
      rows,
      page: state.page,
      perPage: state.perPage,
      pages,
      total,
      from: rows.length === 0 ? 0 : firstShown,
      to: rows.length === 0 ? 0 : firstShown + rows.length - 1,
      window: pageWindow(Math.min(state.page, pages), pages),
      selection: {
        count: allMatching ? Math.max(0, total - except.size) : picked.size,
        page: onPage === 0 ? 'none' : onPage === rows.length ? 'all' : 'some',
        allMatching,
      },
      problems: problems.concat(extra),
      paging: mode,
      search: state.search,
      filters: copyFilters(state.filters),
    };
    if (error !== undefined) view.error = error;
    return view;
  }

  function view(): View<Row> {
    if (viewCache === null) viewCache = buildView();
    return viewCache;
  }

  function notify(): void {
    viewCache = null;
    if (listeners.size === 0) return;
    const v = view();
    for (const l of Array.from(listeners)) l(v);
  }

  /** Whether every page the state shows is already held for the same query, so nothing needs to be asked again. */
  function held(): boolean {
    if (status === 'error' || data.key !== dataKey()) return false;
    for (let p = mode === 'more' ? 1 : state.page; p <= state.page; p++) if (!data.pages.has(p)) return false;
    return true;
  }

  /** After a change of the query: show it (local) or load it (remote). A change that only needs pages already held (the same
   *  query again, or 'pages' and 'more' paging over the same rows) shows them without asking the server. */
  function changed(reload: boolean): void {
    if (source.kind === 'remote' && reload) {
      if (held()) {
        loadNumber++; // a load still running is for another state: its answer is dropped
        if (controller) controller.abort();
        controller = undefined;
        status = 'ready';
        data.first = mode === 'more' ? 1 : state.page;
        data.last = state.page;
        if (running !== null) {
          running = null;
          const waiters = idleWaiters;
          idleWaiters = [];
          notify();
          for (const w of waiters) w();
          return;
        }
        notify();
      } else startLoad();
    } else notify();
  }

  function setProblem(param: string, problem: Problem | undefined): void {
    problems = problems.filter((p) => p.param !== param);
    if (problem) problems.push(problem);
  }

  /** After a new search, filter or sort, edited rows go where they belong: the order is worked out again. */
  function reorder(): void {
    if (anyEdited) cacheKey = null;
  }

  function dropAllMatching(): void {
    allMatching = false;
    except.clear();
  }

  function requireColumn(id: string): DefinedColumn {
    if (!Object.prototype.hasOwnProperty.call(columns, id)) throw new Error('No column "' + id + '" in this table');
    return columns[id];
  }

  // ------------------------------------------------------------------ editing
  /** The row with this id, as shown now; undefined when it is not held. */
  function findRow(id: string): Row | undefined {
    if (source.kind === 'local') {
      for (const row of source.rows) if (rowId(row) === id) return latest(row);
    } else {
      for (const rows of data.pages.values()) for (const row of rows) if (rowId(row) === id) return row;
    }
    return undefined;
  }

  function put(id: string, patch: Record<string, unknown>): void {
    if (source.kind === 'remote') {
      for (const [page, rows] of data.pages) if (rows.some((r) => rowId(r) === id)) data.pages.set(page, rows.map((r) => (rowId(r) === id ? merged(r, patch) : r)));
      return;
    }
    for (const original of source.rows) {
      if (rowId(original) !== id) continue;
      const now = latest(original);
      let next = original;
      // the save function may have written the change into the caller's own row already
      if (Object.keys(patch).every((key) => read(original, key) === patch[key])) edited.delete(original as object);
      else {
        next = merged(now, patch);
        edited.set(original as object, next);
        anyEdited = true;
      }
      const at = cacheRows.indexOf(now);
      if (at >= 0) cacheRows[at] = next; // it stays where it is until the next search, filter or sort
    }
  }

  async function editRow(id: string, input: Record<string, unknown>): Promise<EditResult> {
    const no = (column: string, code: EditResult['problems'][number]['code'], reason: string): EditResult => ({ ok: false, changes: {}, problems: [{ column, code, reason }] });
    const row = findRow(id);
    if (row === undefined) return no('', 'not_found', 'no such row');
    if (source.kind === 'local') matchingLocal(); // the order as it is now, before a value in it changes
    const request = readEdit(spec, { id, changes: input });
    if (request.problems.length > 0) return { ok: false, changes: {}, problems: request.problems };
    const changes: Record<string, unknown> = {};
    for (const column of Object.keys(request.changes)) {
      const value = request.changes[column];
      const before = read(row, column);
      if (!sameValue(columns[column].kind, before, value)) changes[column] = typedValue(columns[column].kind, value, before);
    }
    if (Object.keys(changes).length === 0) return { ok: true, changes, problems: [] };
    let more: unknown;
    if (save) {
      try {
        more = await save({ id, changes: { ...changes }, row });
      } catch (e) {
        return no('', 'save_failed', e instanceof Error ? e.message : String(e));
      }
    }
    if (destroyed) return { ok: true, changes, problems: [] };
    const patch: Record<string, unknown> = typeof more === 'object' && more !== null ? { ...changes, ...(more as Record<string, unknown>) } : changes;
    const given = patch[spec.rowId];
    if (given !== undefined && String(given) !== id) delete patch[spec.rowId]; // an edit never moves a row to another id
    put(id, patch);
    // a load that was running may have read the server before this change
    if (source.kind === 'remote' && running !== null) startLoad();
    else notify();
    return { ok: true, changes: patch, problems: [] };
  }

  // ------------------------------------------------------------------ the methods
  const table: Table<Row> = {
    spec,
    locale,

    setSearch(text) {
      if (spec.search === null) throw new Error('This table has no searchable column');
      const r = readSearch(spec, [typeof text === 'string' ? text : '']);
      setProblem(spec.search.name, r.problem);
      const value = r.problem ? '' : r.value;
      if (value === state.search) return changed(false);
      state.search = value;
      state.page = 1;
      dropAllMatching();
      reorder();
      changed(true);
    },

    sortBy(columnId, opts) {
      const column = requireColumn(columnId);
      if (!column.sortable) throw new Error('The column "' + columnId + '" is not sortable');
      const explicit: SortItem[] | null = state.sort ? state.sort.map((s) => ({ ...s })) : null;
      let next: SortItem[];
      if (opts && opts.add) {
        const base = explicit ?? spec.sort.default.map((s) => ({ ...s }));
        const at = base.findIndex((s) => s.column === columnId);
        if (at < 0) {
          if (base.length >= spec.sort.maxColumns) return;
          base.push({ column: columnId, desc: false });
        } else if (!base[at].desc) {
          base[at].desc = true;
        } else {
          base.splice(at, 1);
        }
        next = base;
      } else {
        const current = explicit !== null && explicit.length === 1 && explicit[0].column === columnId ? explicit[0] : null;
        next = current === null ? [{ column: columnId, desc: false }] : current.desc ? [] : [{ column: columnId, desc: true }];
      }
      state.sort = next.length === 0 || sameSort(next, spec.sort.default) ? null : next;
      state.page = 1;
      setProblem('sort', undefined);
      reorder();
      changed(true);
    },

    setFilter(name, value) {
      const filter = spec.filters.find((f) => f.name === name);
      if (filter === undefined) throw new Error('No filter named "' + name + '" in this table');
      let values: string[];
      if (value === null || value === undefined) values = [];
      else if (Array.isArray(value)) {
        const items = value.map((v) => String(v));
        // A list goes as repeated values, so an item that holds a comma is not split; one item gets a blank second value.
        values = filter.op === 'in' && items.length === 1 ? [items[0], ''] : items;
      } else values = [String(value)];
      const r = readFilter(spec, name, values);
      setProblem(name, r.problem);
      const before = JSON.stringify(state.filters[name] ?? null);
      if (r.problem || r.value === null) delete state.filters[name];
      else state.filters[name] = r.value;
      if (JSON.stringify(state.filters[name] ?? null) === before) return changed(false);
      state.page = 1;
      dropAllMatching();
      reorder();
      changed(true);
    },

    clearFilter(name) {
      table.setFilter(name, null);
    },

    clearFilters() {
      const had = Object.keys(state.filters).length > 0;
      state.filters = {};
      problems = problems.filter((p) => !spec.filters.some((f) => f.name === p.param));
      if (!had) return changed(false);
      state.page = 1;
      dropAllMatching();
      reorder();
      changed(true);
    },

    goToPage(n) {
      const r = readPage([typeof n === 'number' && Number.isInteger(n) ? String(n) : 'x']);
      setProblem('page', r.problem);
      state.page = r.value;
      changed(true);
    },

    setPageSize(n) {
      const r = readPerPage(spec, [typeof n === 'number' && Number.isInteger(n) && n >= 0 ? String(n) : 'x']);
      setProblem('per_page', r.problem);
      state.perPage = r.value;
      state.page = 1;
      changed(true);
    },

    setPagingMode(next) {
      if (next !== 'pages' && next !== 'more') throw new Error("paging must be 'pages' or 'more'");
      if (next === mode) return;
      mode = next;
      changed(true);
    },

    loadMore() {
      if (mode !== 'more') return false;
      const v = view();
      if (state.page >= v.pages) return false;
      state.page++;
      changed(true);
      return true;
    },

    select(ids) {
      for (const raw of ids) {
        const id = String(raw);
        except.delete(id);
        picked.add(id);
      }
      notify();
    },

    unselect(ids) {
      for (const raw of ids) {
        const id = String(raw);
        if (allMatching) except.add(id);
        picked.delete(id);
      }
      notify();
    },

    selectPage() {
      table.select(view().rows.map((r) => r.id));
    },

    selectAllMatching() {
      allMatching = true;
      except.clear();
      notify();
    },

    clearSelection() {
      allMatching = false;
      except.clear();
      picked.clear();
      notify();
    },

    isSelected(id) {
      return isSelectedId(String(id));
    },

    getSelection() {
      return { allMatching, ids: Array.from(picked), except: Array.from(except), query: writeQuery(spec, { ...state, page: 1, perPage: spec.paging.size }) };
    },

    setColumnHidden(id, hidden) {
      requireColumn(id);
      if (hidden) layout.hidden[id] = true;
      else delete layout.hidden[id];
      notify();
    },

    moveColumn(id, toIndex) {
      requireColumn(id);
      if (!Number.isInteger(toIndex)) throw new Error('toIndex must be a whole number');
      const from = layout.order.indexOf(id);
      layout.order.splice(from, 1);
      layout.order.splice(Math.max(0, Math.min(toIndex, layout.order.length)), 0, id);
      notify();
    },

    setColumnWidth(id, px) {
      requireColumn(id);
      if (typeof px !== 'number' || !isFinite(px) || px <= 0) throw new Error('A width must be a number of pixels above 0');
      layout.widths[id] = px;
      notify();
    },

    setColumnPinned(id, pin) {
      requireColumn(id);
      if (pin !== null && pin !== 'start' && pin !== 'end') throw new Error("A column is pinned at 'start' or 'end', or null");
      if (pin === null) delete layout.pinned[id];
      else layout.pinned[id] = pin;
      notify();
    },

    async edit(id, changes) {
      const key = String(id);
      for (const column of Object.keys(changes)) if (!requireColumn(column).editable) throw new Error('The column "' + column + '" is not editable');
      if (!canSave) throw new Error('Editing server rows needs the save option');
      if (Object.keys(changes).length === 0) return { ok: true, changes: {}, problems: [] };
      const run = (saving.get(key) ?? Promise.resolve()).then(() => editRow(key, changes));
      const done = run.catch(() => {});
      saving.set(key, done);
      void done.then(() => saving.get(key) === done && saving.delete(key));
      return run;
    },

    getState() {
      const hidden: string[] = [];
      for (const id of layout.order) if (layout.hidden[id]) hidden.push(id);
      return {
        v: 1,
        search: state.search,
        filters: copyFilters(state.filters),
        sort: state.sort ? sortText(state.sort) : '',
        page: state.page,
        perPage: state.perPage,
        paging: mode,
        columns: { order: layout.order.slice(), hidden, widths: { ...layout.widths }, pinned: { ...layout.pinned } },
      };
    },

    setState(saved) {
      const s = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>;
      const input: Record<string, unknown> = {};
      if (spec.search !== null && typeof s.search === 'string') input[spec.search.name] = s.search;
      const filters = typeof s.filters === 'object' && s.filters !== null ? (s.filters as Record<string, unknown>) : {};
      for (const f of spec.filters) {
        const v = filters[f.name];
        if (Array.isArray(v)) input[f.name] = v.length === 1 && String(v[0]).indexOf(',') >= 0 ? [v[0], ''] : v;
        else if (v !== undefined) input[f.name] = v;
      }
      if (typeof s.sort === 'string') input.sort = s.sort;
      if (s.page !== undefined) input.page = s.page;
      if (s.perPage !== undefined) input.per_page = s.perPage;
      applyRead(readQuery(spec, input));
      if (s.paging === 'pages' || s.paging === 'more') mode = s.paging;
      const cols = typeof s.columns === 'object' && s.columns !== null ? (s.columns as Record<string, unknown>) : null;
      if (cols) {
        if (Array.isArray(cols.order)) {
          const known = cols.order.filter((id): id is string => typeof id === 'string' && Object.prototype.hasOwnProperty.call(columns, id));
          const unique = known.filter((id, i) => known.indexOf(id) === i);
          layout.order = unique.concat(spec.columns.map((c) => c.id).filter((id) => unique.indexOf(id) < 0));
        }
        if (Array.isArray(cols.hidden)) {
          layout.hidden = {};
          for (const id of cols.hidden) if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(columns, id)) layout.hidden[id] = true;
        }
        if (typeof cols.widths === 'object' && cols.widths !== null) {
          layout.widths = {};
          for (const [id, px] of Object.entries(cols.widths as Record<string, unknown>)) {
            if (Object.prototype.hasOwnProperty.call(columns, id) && typeof px === 'number' && isFinite(px) && px > 0) layout.widths[id] = px;
          }
        }
        if (typeof cols.pinned === 'object' && cols.pinned !== null) {
          layout.pinned = {};
          for (const [id, pin] of Object.entries(cols.pinned as Record<string, unknown>)) {
            if (Object.prototype.hasOwnProperty.call(columns, id) && (pin === 'start' || pin === 'end')) layout.pinned[id] = pin;
          }
        }
      }
      changed(true);
    },

    toQuery() {
      if (source.kind === 'local') view(); // moves a page past the end to the last page first
      return writeQuery(spec, state);
    },

    fromQuery(text) {
      applyRead(readQuery(spec, text));
      changed(true);
    },

    view,

    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('subscribe needs a function');
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    refresh() {
      if (source.kind === 'remote') {
        data.key = '';
        startLoad();
      }
      else {
        cacheKey = null;
        notify();
      }
    },

    settled() {
      if (running === null) return Promise.resolve(view());
      return new Promise((resolve) => idleWaiters.push(() => resolve(view())));
    },

    async exportData(opts) {
      const which = opts && opts.rows === 'matching' ? 'matching' : 'page';
      const cols = visibleColumns();
      let rows: Row[];
      if (which === 'page') rows = view().rows.map((r) => r.row);
      else if (source.kind === 'local') rows = matchingLocal().slice();
      else rows = await loadAll();
      return { columns: cols, rows: rows.map((row) => cols.map((c) => read(row, c.id))) };
    },

    async exportCsv(opts) {
      const { columns: cols, rows } = await table.exportData(opts);
      const lines = rows.map((values) => values.map((value, i) => (opts && opts.formatted ? formatters[cols[i].id](value) : rawText(cols[i], value))));
      return csvText(cols, lines, !!(opts && opts.bom));
    },

    destroy() {
      destroyed = true;
      listeners.clear();
      if (controller) controller.abort();
      loadNumber++;
    },
  };

  /** Every matching row of server data, asked for maxSize rows at a time. */
  async function loadAll(): Promise<Row[]> {
    const remote = source as RemoteSource<Row>;
    const size = spec.paging.maxSize;
    const out: Row[] = [];
    for (let page = 1; page <= PAGE_MAX; page++) {
      const answer = await remote.load(writeQuery(spec, { ...state, page, perPage: size }), undefined);
      checkResponse(answer);
      for (const r of answer.rows) out.push(r);
      if (answer.rows.length === 0 || page * answer.perPage >= answer.total) break;
    }
    return out;
  }

  function applyRead(r: ReturnType<typeof readQuery>): void {
    const sameMatching = r.state.search === state.search && JSON.stringify(r.state.filters) === JSON.stringify(state.filters);
    if (!sameMatching) dropAllMatching();
    if (!sameMatching || JSON.stringify(r.state.sort) !== JSON.stringify(state.sort)) reorder();
    state = r.state;
    problems = r.problems;
  }

  if (source.kind === 'remote') {
    if (options.answer !== undefined) {
      const answer = options.answer;
      checkResponse(answer);
      state.page = Math.min(Math.max(1, answer.page), PAGE_MAX);
      state.perPage = answer.perPage;
      data = { key: dataKey(), pages: new Map([[state.page, answer.rows]]), first: state.page, last: state.page, total: answer.total, ignored: serverProblems(answer) };
      status = 'ready';
    } else startLoad();
  } else if (options.answer !== undefined) throw new TypeError('answer is for server rows (remoteRows) only');
  return table;
}

function merged<Row>(row: Row, patch: Record<string, unknown>): Row {
  if (Array.isArray(row)) return Object.assign(row.slice(), patch) as unknown as Row;
  return Object.assign(Object.create(Object.getPrototypeOf(row)), row, patch) as Row;
}

/** Whether a new value in its normal form is what the row holds already. */
function sameValue(kind: Kind, before: unknown, value: string | null): boolean {
  if (value === null || isEmpty(before)) return value === null && isEmpty(before);
  if (kind === 'int' || kind === 'decimal') return numberText(before) === value;
  if (kind === 'bool') return boolValue(before) === (value === 'true');
  if (kind === 'date') return dateText(before) === value;
  return String(before) === value;
}

/** A normal form as the value to hold, in the type the row used: a number stays a number while no digit is lost. */
function typedValue(kind: Kind, value: string | null, before: unknown): unknown {
  if (value === null) return null;
  if (kind === 'bool') return typeof before === 'number' ? (value === 'true' ? 1 : 0) : value === 'true';
  if (kind === 'int' || kind === 'decimal') return typeof before !== 'string' && numberText(Number(value)) === value ? Number(value) : value;
  return value;
}

function copyFilters(filters: Record<string, string | string[]>): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of Object.keys(filters)) {
    const v = filters[key];
    out[key] = Array.isArray(v) ? v.slice() : v;
  }
  return out;
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}

function isAbort(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError';
}

function checkResponse(answer: unknown): void {
  const a = answer as ServerResponse<unknown> | null;
  if (typeof a !== 'object' || a === null || !Array.isArray(a.rows)) throw new Error('The server answer has no rows list');
  for (const key of ['total', 'page', 'perPage'] as const) {
    const n = a[key];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) throw new Error('The server answer has no whole number ' + key);
  }
  if (a.perPage < 1 || a.page < 1) throw new Error('The server answer has a page or perPage below 1');
}

function serverProblems(answer: ServerResponse<unknown>): Problem[] {
  const out: Problem[] = [];
  if (!Array.isArray(answer.ignored)) return out;
  for (const item of answer.ignored) {
    if (typeof item !== 'object' || item === null || typeof item.param !== 'string') continue;
    const code = KNOWN_CODES.indexOf(item.code) >= 0 ? (item.code as Problem['code']) : 'bad_value';
    out.push({ param: item.param, code, reason: typeof item.reason === 'string' ? item.reason : '' });
  }
  return out;
}
