---
title: React
---

# React (`@plaidgrid/react`)

The same table in React 18 and 19, in two shapes. `<PlaidTable>` is the [web table](web-table.md) as a component: search, filters, sorting, selection, columns menu, pager, and cards on a phone. `usePlaidTable()` is the [core](core.md) as a hook, for markup that is all yours. The component hands an element to `@plaidgrid/dom` and lets it draw, so it looks and behaves exactly like the web table elsewhere.

This package is new and comes with the next version. It is not on npm yet: until then, [install it from the repository](#before-it-is-on-npm).

## A table

```tsx
import { PlaidTable } from '@plaidgrid/react';
import '@plaidgrid/dom/plaidgrid.css';
import spec from './invoices.table.json';

const cells = {
  status: (cell, row) => <Badge tone={row.late ? 'red' : 'green'}>{cell.text}</Badge>,
};

export function Invoices({ invoices }) {
  return (
    <PlaidTable
      spec={spec}
      rows={invoices}
      caption={`Invoices (${invoices.length})`}
      syncUrl
      render={cells}
      onRowActivate={(row) => open(row.id)}
    />
  );
}
```

- **`rows` is your state.** A new array shows at once and keeps the search, filters, sort, page and selection. Only rows that differ count, so `rows={all.filter(...)}` is fine; rows built anew on every render (`all.map((r) => ({ ...r }))`) belong in `useMemo`.
- **`render`** gives React content for a column's cells, in the table and on the cards. It follows your state and keeps the state of its own components. Buttons in it work; they do not open the row.
- **Every other option of [`mount`](web-table.md#options-of-mountelement-table-options)** is a prop: `messages`, `locale`, `syncUrl`, `selectable`, `filters`, `columnsMenu`, `pageSizes`, `valueLabels`, `onRowActivate`, `cardBelow`, `layout`, `cardHeading`, `classes`, `unstyled`, `fallbackLink`. Options are compared by content and functions follow the newest render, so writing them inline costs nothing. One that really changed draws the table again in place, with its state and focus.
- `className`, `id`, `style`, `data-*` and `aria-*` go on a `<div>` around the table.
- The `ref` is what `mount` returns: `table` and `layout()`.

## Rows from a server

```tsx
<PlaidTable
  spec={spec}
  caption="Invoices"
  load={(query, signal) => fetch('/api/invoices?' + query, { signal }).then((r) => r.json())}
/>
```

`load` gets the query and answers in [format v1](query-format.md), which the [Node and PHP adapters](servers.md) write. It is asked once per page, never while React renders and never on a server; a component that leaves the page stops its request. A new `load` function does not ask again by itself: when it depends on something outside the table, such as a customer, give the component a `key` for it, or call `table.refresh()`. `answer` takes a first page that came with the HTML, so nothing is asked for it.

## The table from outside

Make the table with the hook and give it to the component, to read it or act on it anywhere:

```tsx
function Invoices() {
  const { table, view } = usePlaidTable({ spec, load });
  return (
    <>
      <button disabled={view.selection.count === 0} onClick={() => markPaid(table.getSelection()).then(() => table.refresh())}>
        Mark {view.selection.count} as paid
      </button>
      <PlaidTable table={table} caption="Invoices" />
    </>
  );
}
```

A component that only needs to read a table takes `useTableView(table)`.

## Your own markup

```tsx
const { table, view } = usePlaidTable({ spec, rows });

<input type="search" value={view.search} onChange={(e) => table.setSearch(e.target.value)} />
<ul>{view.rows.map((r) => <li key={r.id}>{r.cells.map((c) => c.text).join(' · ')}</li>)}</ul>
<button disabled={view.page === view.pages} onClick={() => table.goToPage(view.page + 1)}>Next</button>
```

`view` holds everything the screen needs and `table` every method; both are described in [the core](core.md). The hook also takes `locale`, `read`, `query`, `paging` and `memoryLimit`. It draws in full on a server; `<PlaidTable>` is an empty box there and fills when the page's script runs. The package is marked `'use client'`.

## Before it is on npm

In a copy of the repository:

```sh
npm ci
npm run pack:app -- ../my-app     # writes .tgz files into ../my-app/vendor and prints the next line
```

In the app, with the `vendor` folder kept in its repository:

```sh
npm install ./vendor/plaidgrid-core-0.1.0.tgz ./vendor/plaidgrid-dom-0.1.0.tgz ./vendor/plaidgrid-react-0.1.0.tgz
```

[`examples/react`](https://github.com/Rafli1709/plaidgrid/tree/main/examples/react) is a Vite app with all of the above.
