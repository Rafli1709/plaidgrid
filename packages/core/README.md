# @plaidgrid/core

The headless core of plaidgrid. It takes a table definition and a source of rows, keeps the state, and answers one question: what should the screen show now? It never touches the screen, the network or files.

No runtime dependencies. ES2020, no enums or namespaces, `.ts` import endings, and no `Buffer`, `fs`, `process`, `window` or `document` in its source (a test checks this), so it runs unchanged in browsers, Node 20+, Bun, Deno and Hermes.

Version 0.2.0. The web table (`@plaidgrid/dom`), its phone card view and the server adapters are built on it. Install with `npm install @plaidgrid/core`; the [manual](https://rafli1709.github.io/plaidgrid/manual/), [examples](https://rafli1709.github.io/plaidgrid/examples/) and [reference](https://rafli1709.github.io/plaidgrid/core.html) are on the docs site.

```ts
import { defineTable, createTable, localRows, remoteRows } from '@plaidgrid/core';

const spec = defineTable(invoicesJson);          // checks the definition, throws naming the field
const table = createTable({
  spec,
  source: localRows(invoices),                    // or remoteRows({ load: (query, signal) => fetch(...).then(r => r.json()) })
  locale: 'id-ID',
  query: location.search,                         // optional starting state
  // answer: { rows, total, page, perPage },      // server rows only: the starting page is already on screen, so it is not asked for
});

table.subscribe((view) => render(view));
table.setSearch('ann');
table.sortBy('due');                              // asc, then desc, then the default; { add: true } keeps earlier columns
table.setFilter('status', ['open', 'late']);
table.goToPage(2);
history.replaceState(null, '', '?' + table.toQuery());
```

## API

| Method | What it does |
|---|---|
| `setSearch(text)` | Sets the search, back to page 1 |
| `sortBy(columnId, { add? })` | Asc, then desc, then the default sort; `add` keeps earlier sort columns (Shift-click), up to `sort.maxColumns` |
| `setFilter(name, value)` / `clearFilter(name)` / `clearFilters()` | By the filter's name; a list for `in`; back to page 1 |
| `goToPage(n)` / `setPageSize(n)` / `setPagingMode('pages' or 'more')` / `loadMore()` | Paging; `loadMore` only in 'more' mode, returns false at the end |
| `select(ids)` / `unselect(ids)` / `selectPage()` / `selectAllMatching()` / `clearSelection()` / `isSelected(id)` | Selection by row id |
| `getSelection()` | `{ allMatching, ids, except, query }`, for an action on the server |
| `setColumnHidden(id, hidden)` / `moveColumn(id, toIndex)` / `setColumnWidth(id, px)` | Layout, kept in state |
| `getState()` / `setState(state)` | The whole state as JSON, for saved views; `setState` checks it like a query |
| `toQuery()` / `fromQuery(text)` | The state as a URL query, for links and the Back button |
| `view()` | What to show now (below) |
| `subscribe(listener)` | Called with the new view after every change; returns an unsubscribe function |
| `refresh()` | Loads the current page again |
| `settled()` | Resolves with the view once no load is running |
| `exportCsv({ rows: 'page' or 'matching', formatted?, bom? })` | CSV text (a Promise); server data is fetched `paging.maxSize` rows at a time |
| `exportData({ rows, formatted? })` | The same columns and rows as data (a Promise), for another file format |
| `edit(id, changes)` | Checks and stores a change to `editable` columns (a Promise of `{ ok, changes, problems }`), through the `save` option |
| `setColumnPinned(id, 'start' \| 'end' \| null)` | Keeps a column at one side of a wide table |
| `destroy()` | Drops listeners and aborts a running load |

`readQuery(spec, input)` and `writeQuery(spec, state)` read and write the query format on their own, and `readEdit(spec, body)` checks a saved change, all for the server adapters.

`exportXlsx(table, { rows, formatted?, sheet? })` from `@plaidgrid/core/xlsx` (a separate import) makes an Excel file.

With server rows, `answer` gives the server's answer for the starting state when it is already on the page (a table a PHP page printed, which `enhance()` in `@plaidgrid/dom` takes over). The table shows it at once and asks for nothing until the state changes. A change that only needs pages the table already holds asks for nothing either: the same query again (as an address read at start can give), or switching between `'pages'` and `'more'` paging over the same rows. A load still running for another state is then dropped.

A wrong value from a visitor (in the address, a saved state or a setter) is never thrown: it is left out and shown in `view().problems` as `{ param, code, reason }`. A programming mistake (an unknown column or filter name) throws.

## The view

```ts
interface View<Row> {
  status: 'ready' | 'loading' | 'error';
  headers: { id; title; align; sort: 'asc' | 'desc' | null; sortIndex: number | null; sortable; kind; width; priority; pin; editable }[];
  rows: { id: string; row: Row; cells: { id: string; value: unknown; text: string }[]; selected: boolean }[];
  page; perPage; pages; total;
  from; to;                                  // first and last row number shown, 0 and 0 when none
  window: (number | '…')[];                  // e.g. [1, 2, 3, 4, 5, '…', 9]
  selection: { count; page: 'none' | 'some' | 'all'; allMatching };
  problems: { param; code; reason }[];
  paging: 'pages' | 'more'; search; filters;
  error?: string;
}
```

`headers` carry `sortable`, `kind`, `width`, `priority`, `pin` and `editable`, and each row carries `selected`, because the web table and the card view need them.

## Tests

`npm test` at the repo root runs the shared cases of `spec/cases` (every one must pass, or be listed in `cases.skip.json` with a reason) and the core's own tests: definition errors, the platform rules, the table methods, and server data through a stand-in server (late answers dropped, a page past the end, errors, 'more' paging, CSV of every page).
