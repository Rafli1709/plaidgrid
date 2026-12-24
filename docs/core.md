---
title: The core
---

# The core (`@plaidgrid/core`)

The core takes a table definition and a source of rows, keeps the state, and answers one question: what should the screen show now? It never touches the screen, the network or files, so you can draw its view with any markup or framework. It has no dependencies and runs unchanged in browsers, Node 20+, Bun, Deno and Hermes.

```ts
import { defineTable, createTable, localRows, remoteRows } from '@plaidgrid/core';

const table = createTable({
  spec: defineTable(invoicesJson),
  source: localRows(invoices),   // or remoteRows({ load: (query, signal) => fetch('/api/invoices?' + query, { signal }).then((r) => r.json()) })
  locale: 'id-ID',
  query: location.search,        // optional starting state
});

const stop = table.subscribe((view) => render(view));
table.setSearch('ann');
table.sortBy('due');             // asc, then desc, then the default; { add: true } keeps earlier columns
table.setFilter('status', ['open', 'late']);
table.goToPage(2);
history.replaceState(null, '', '?' + table.toQuery());
```

## `createTable(options)`

| Option | What it is |
|---|---|
| `spec` | The definition, raw or from `defineTable` (needed) |
| `source` | `localRows(rows)` or `remoteRows({ load: (query, signal) => Promise })` (needed) |
| `locale` | For text order and formats |
| `read` | Per column, how to get the value from a row; sorting and filters use it too |
| `paging` | `'pages'` (default) or `'more'` |
| `query` | A starting state, as `toQuery()` writes it, such as `location.search` |
| `answer` | Server rows only: the server's answer for the starting state already on the page, so it is not asked for |
| `memoryLimit` | Above this many `localRows`, `view().problems` reports `too_many_rows` (default 20,000) |
| `save` | Stores a change to an editable column (since 0.3): `({ id, changes, row }) => void | Promise`. Server rows need it to be edited |

## Methods

| Method | What it does |
|---|---|
| `setSearch(text)` | Sets the search, back to page 1 |
| `sortBy(columnId, { add? })` | Asc, then desc, then the default sort |
| `setFilter(name, value)`, `clearFilter(name)`, `clearFilters()` | By the filter's name; a list for `in`; back to page 1 |
| `goToPage(n)`, `setPageSize(n)`, `setPagingMode('pages' or 'more')`, `loadMore()` | Paging |
| `select(ids)`, `unselect(ids)`, `selectPage()`, `selectAllMatching()`, `clearSelection()`, `isSelected(id)`, `getSelection()` | Selection by row id; "all matching" is kept as "all except these", so it works with server rows |
| `setColumnHidden(id, hidden)`, `moveColumn(id, toIndex)`, `setColumnWidth(id, px)`, `setColumnPinned(id, 'start', 'end' or null)` | Layout, kept in the state |
| `edit(id, { column: value })` | A promise of `{ ok, changes, problems }`: checks the values, calls `save`, and shows the change (see [Editing](#editing)) |
| `getState()`, `setState(state)` | The whole state as JSON, for saved views |
| `toQuery()`, `fromQuery(text)` | The state as a query string, for links and the Back button |
| `view()`, `subscribe(listener)` | What to show now, and a call after every change |
| `refresh()` | Work out local rows again, or ask the server again |
| `settled()` | A promise of the view once no load is running |
| `exportCsv({ rows: 'page' or 'matching', formatted?, bom? })` | A promise of CSV text, guarded against spreadsheet formulas |
| `exportData({ rows: 'page' or 'matching' })` | A promise of the visible columns and the raw values, for a file of your own |
| `destroy()` | Drop listeners and abort a running load |

A wrong value from a visitor (in the address, a saved state or a setter) is never thrown: it is left out and listed in `view().problems`. A programming mistake, such as an unknown column or filter name, throws.

## The view

`view()` gives the status (`ready`, `loading` or `error`), the headers with their sort state, the rows with each cell's value and formatted text, the page, page count, total, first and last row shown, the page window (`[1, 2, 3, 4, 5, '…', 9]`), the selection, and the problems found in the query.

```ts
interface View<Row> {
  status: 'ready' | 'loading' | 'error';
  headers: { id; title; align; sort: 'asc' | 'desc' | null; sortIndex: number | null; sortable; kind; width; priority; pin; editable }[];
  rows: { id: string; row: Row; cells: { id: string; value: unknown; text: string }[]; selected: boolean }[];
  page; perPage; pages; total;
  from; to;                     // first and last row number shown, 0 and 0 when none
  window: (number | '…')[];
  selection: { count; page: 'none' | 'some' | 'all'; allMatching };
  problems: { param; code; reason }[];
  paging: 'pages' | 'more'; search; filters;
  error?: string;
}
```

## Editing

`table.edit(id, changes)` takes the columns the definition marks [`editable`](definition.md#editing). A wrong value is never thrown: nothing is saved and `problems` says why. A `save` that throws does the same, with `save_failed` and the error's message. A change to one row is saved after the one before it. The row keeps its place until the next search, filter or sort, so a row being edited does not jump away.

```ts
const result = await table.edit('INV-001', { amount: '1500000' });
if (!result.ok) show(result.problems); // [{ column, code, reason }]
```

With rows in the page the change is kept in the table; when `save` writes it into your own row, or your rows are replaced with new ones, the new ones win. Whether someone may change a row is for your server to check.

## Excel

The visible columns as a real `.xlsx` file, written by the package itself with no library, as a separate import so that only pages that use it pay for it:

```ts
import { exportXlsx, XLSX_TYPE } from '@plaidgrid/core/xlsx';

const bytes = await exportXlsx(table, { rows: 'matching' }); // or 'page'
const link = document.createElement('a');
link.href = URL.createObjectURL(new Blob([bytes], { type: XLSX_TYPE }));
link.download = 'invoices.xlsx';
link.click();
URL.revokeObjectURL(link.href);
```

Numbers, dates and yes-or-no are real Excel values that can be summed and sorted; `formatted: true` writes them as text, as on screen. Text is always written as text, so nothing in a cell can run as a formula. `sheet` names the sheet.

## Server rows

With `remoteRows`, the core hands `load` the query text and an abort signal for each change. Each load is numbered, and an answer older than the newest request is dropped, so fast typing never shows old rows. A page past the end asks once more for the last page.

The full API is in the [`@plaidgrid/core` README](https://github.com/Rafli1709/plaidgrid/blob/main/packages/core/README.md).
