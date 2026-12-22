// SPDX-License-Identifier: MIT
// createTable(): keeps the state and answers one question, what should the screen show now. It never touches the screen, the
// network or files: a remote source's load function does the fetching.

import type {
  CsvOptions,
  DefinedColumn,
  DefinedTable,
  HeaderView,
  LocalSource,
  PagingMode,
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
import { comparator, fullSort, matcher, textCompare } from './rows.ts';
import type { Reader, TextCompare } from './rows.ts';
import { pageCount, pageWindow } from './paging.ts';
import { makeFormatter, rawText } from './format.ts';
import type { Formatter } from './format.ts';
import { csvText } from './csv.ts';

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
}

export interface Table<Row> {
  readonly spec: DefinedTable;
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
  };
  for (const c of spec.columns) {
    if (c.hidden) layout.hidden[c.id] = true;
    if (c.width !== undefined) layout.widths[c.id] = c.width;
  }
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
      const found = local.rows.filter(test);
      found.sort(comparator(spec, fullSort(spec, state.sort), read, compareText));
      cacheRows = found;
      cacheKey = key;
    }
    return cacheRows;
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

  function visibleColumns(): DefinedColumn[] {
    return layout.order.filter((id) => !layout.hidden[id]).map((id) => columns[id]);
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

  function dropAllMatching(): void {
    allMatching = false;
    except.clear();
  }

  function requireColumn(id: string): DefinedColumn {
    if (!Object.prototype.hasOwnProperty.call(columns, id)) throw new Error('No column "' + id + '" in this table');
    return columns[id];
  }

  // ------------------------------------------------------------------ the methods
  const table: Table<Row> = {
    spec,

    setSearch(text) {
      if (spec.search === null) throw new Error('This table has no searchable column');
      const r = readSearch(spec, [typeof text === 'string' ? text : '']);
      setProblem(spec.search.name, r.problem);
      const value = r.problem ? '' : r.value;
      if (value === state.search) return changed(false);
      state.search = value;
      state.page = 1;
      dropAllMatching();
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
        columns: { order: layout.order.slice(), hidden, widths: { ...layout.widths } },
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

    async exportCsv(opts) {
      const which = opts && opts.rows === 'matching' ? 'matching' : 'page';
      const cols = visibleColumns();
      let rows: Row[];
      if (which === 'page') rows = view().rows.map((r) => r.row);
      else if (source.kind === 'local') rows = matchingLocal().slice();
      else rows = await loadAll();
      const lines = rows.map((row) =>
        cols.map((c) => {
          const value = read(row, c.id);
          return opts && opts.formatted ? formatters[c.id](value) : rawText(c, value);
        }),
      );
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
