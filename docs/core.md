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

## Methods

| Method | What it does |
|---|---|
| `setSearch(text)` | Sets the search, back to page 1 |
| `sortBy(columnId, { add? })` | Asc, then desc, then the default sort |
| `setFilter(name, value)`, `clearFilter(name)`, `clearFilters()` | By the filter's name; a list for `in`; back to page 1 |
| `goToPage(n)`, `setPageSize(n)`, `setPagingMode('pages' or 'more')`, `loadMore()` | Paging |
| `select(ids)`, `unselect(ids)`, `selectPage()`, `selectAllMatching()`, `clearSelection()`, `isSelected(id)`, `getSelection()` | Selection by row id; "all matching" is kept as "all except these", so it works with server rows |
| `setColumnHidden(id, hidden)`, `moveColumn(id, toIndex)`, `setColumnWidth(id, px)` | Layout, kept in the state |
| `getState()`, `setState(state)` | The whole state as JSON, for saved views |
| `toQuery()`, `fromQuery(text)` | The state as a query string, for links and the Back button |
| `view()`, `subscribe(listener)` | What to show now, and a call after every change |
| `refresh()`, `exportCsv(options)`, `destroy()` | Load again, CSV text (guarded against formulas), drop listeners |

## The view

`view()` gives the status (`ready`, `loading` or `error`), the headers with their sort state, the rows with each cell's value and formatted text, the page, page count, total, first and last row shown, the page window (`[1, 2, 3, 4, 5, '…', 9]`), the selection, and the problems found in the query.

## Server rows

With `remoteRows`, the core hands `load` the query text and an abort signal for each change. Each load is numbered, and an answer older than the newest request is dropped, so fast typing never shows old rows. A page past the end asks once more for the last page.

The full API is in the [`@plaidgrid/core` README](https://github.com/Rafli1709/plaidgrid/blob/main/packages/core/README.md).
