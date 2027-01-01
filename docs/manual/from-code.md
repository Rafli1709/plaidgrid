---
title: Use the table from code
---

# 6. Use the table from code

`createTable` gives you the `table` object. Everything a visitor can do, you can do with it, and `mount` redraws by itself.

```js
const table = createTable({ spec: definition, source: localRows(rows) });
const ui = mount(element, table, { caption: 'Invoices' });
```

## Methods

| You want to | Call |
|---|---|
| Search | `table.setSearch('warung')` |
| Sort by a column | `table.sortBy('amount')`: again for Z to A, a third time for the default |
| Add a second sort column | `table.sortBy('client', { add: true })` |
| Filter | `table.setFilter('status', ['late', 'sent'])` (the filter's name; a list for `in`) |
| Remove filters | `table.clearFilter('status')`, `table.clearFilters()` |
| Change page or size | `table.goToPage(3)`, `table.setPageSize(50)` |
| Show, move and pin columns | `table.setColumnHidden('note', false)`, `table.moveColumn('amount', 0)`, `table.setColumnWidth('client', 240)`, `table.setColumnPinned('no', 'start')` |
| Change a value | `await table.edit('INV-1', { note: 'called' })` ([editing](#save-edits)) |
| Tick rows | `table.select(['INV-1'])`, `table.unselect(ids)`, `table.selectPage()`, `table.selectAllMatching()`, `table.clearSelection()` |
| Draw again after the data changed | `table.refresh()` |
| Stop listening | `table.destroy()`, and `ui.destroy()` to empty the element |

[Try them on buttons](../examples/control-from-code.html).

A bad **value** (say, page `-1`) is never an error: it is left out and listed in `table.view().problems`. A wrong **name** (a column or filter that does not exist) throws, so typos show at once.

## Know what happened

```js
const stop = table.subscribe((view) => {
  console.log(view.total + ' rows match, page ' + view.page + ' of ' + view.pages);
});
```

It runs after every change. `stop()` ends it. [See it run](../examples/events.html).

`view` holds what is on screen: `rows` (with each cell's `value` and `text`), `headers` (with the sort state), `page`, `pages`, `total`, `from`, `to`, `selection`, `search`, `filters`, `status` (`'ready'`, `'loading'` or `'error'`) and `problems`.

## Selected rows

`table.getSelection()` returns:

```js
{ allMatching: false, ids: ['INV-1', 'INV-7'], except: [], query: '' }
```

- When `allMatching` is `false`, act on `ids`.
- When it is `true`, the person chose "Select all matching": act on every row matching `query`, except those in `except`.

For rows that are all in the browser:

```js
function selectedRows() {
  const s = table.getSelection();
  if (!s.allMatching) return rows.filter((r) => s.ids.includes(r.no));
  const all = createTable({ spec: definition, source: localRows(rows), query: s.query, paging: 'more' });
  while (all.loadMore()) {}
  return all.view().rows.map((r) => r.row).filter((r) => !s.except.includes(r.no));
}
```

For server rows, send the object to your server, which finds the rows with the same query: see [chapter 7](server-node.md#act-on-the-selected-rows) or [8](server-php.md#act-on-the-selected-rows). [See it run](../examples/selection.html).

> `table.isSelected(id)` answers "is this row ticked". After "Select all matching" it is only meaningful for rows that match the current search and filters.

## Download as CSV

```js
const csv = await table.exportCsv({ rows: 'matching', formatted: true, bom: true });
```

`rows` is `'page'` or `'matching'`; `formatted` writes numbers and dates as on screen; `bom` helps Excel read accents. Where Excel separates with semicolons (Indonesian or German settings, for example), opening a comma CSV by double-click can split the cells in the wrong place, and the formula guard cannot protect a text that holds a semicolon: give those people [an Excel file](#download-as-excel) instead. [With a download button](../examples/csv-export.html).

## Download as Excel

A real `.xlsx` file, with numbers and dates as Excel values. It is a separate import, so only pages that use it download it:

```js
import { exportXlsx, XLSX_TYPE } from '@plaidgrid/core/xlsx';

const bytes = await exportXlsx(table, { rows: 'matching' });
const link = document.createElement('a');
link.href = URL.createObjectURL(new Blob([bytes], { type: XLSX_TYPE }));
link.download = 'invoices.xlsx';
link.click();
URL.revokeObjectURL(link.href);
```

[With a download button](../examples/excel-export.html).

## Save edits

[Editable](features.md#editing) columns change in the table. Give `save` to `createTable` (or to `enhance`) to store a change; it gets the row's id, the changed values (numbers, `YYYY-MM-DD` dates, `true`/`false`, `null`) and the row:

```js
const table = createTable({
  spec,
  source: localRows(invoices),
  async save({ id, changes }) {
    const res = await fetch('/api/invoices/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, changes }) });
    if (!res.ok) throw new Error('Could not save'); // the field stays open with this message
  },
});
```

The server checks the change again with [`readEdit`](../servers.md#saving-edits), and **must also check who may change what**.

## Remember the view

```js
localStorage.setItem('view', JSON.stringify(table.getState()));
// next visit, before mount:
const saved = localStorage.getItem('view');
if (saved) table.setState(JSON.parse(saved));
```

[See it run](../examples/save-a-view.html).

## Keep the view in the address

```js
mount(element, table, { caption: 'Invoices', syncUrl: true });
```

The address then reads like `?status=late&sort=-amount`: links open the same view, and Back returns to the one before. Use it on one table per page. [See it run](../examples/view-in-the-address.html).

## Your own screen

The core does not need the web table. `view()` and `subscribe()` are enough to draw any markup: [an example](../examples/your-own-markup.html). The [core reference](../core.md) lists everything.

## In React

[`@plaidgrid/react`](../react.md) has the table as a component and the core as a hook. Install it with `npm install @plaidgrid/react`.

```jsx
import { PlaidTable } from '@plaidgrid/react';
import '@plaidgrid/dom/plaidgrid.css';
import definition from './invoices.table.json'; // from step 2

const cells = { status: (cell) => <b>{cell.text}</b> }; // your own content for a column

export function Invoices({ rows }) {
  return <PlaidTable spec={definition} rows={rows} caption="Invoices" render={cells} />;
}
```

## In Vue, Svelte and Angular

The table is a component there too, with your own content in its cells the framework's way: [Vue, Svelte and Angular](../frameworks.md).

```html
<script setup>
import { PlaidTable } from '@plaidgrid/vue';
import '@plaidgrid/dom/plaidgrid.css';
import definition from './invoices.table.json'; // from step 2

defineProps(['rows']);
</script>

<template>
  <PlaidTable :spec="definition" :rows="rows" caption="Invoices">
    <template #cell-status="{ cell }"><b>{{ cell.text }}</b></template>
  </PlaidTable>
</template>
```

In a page with no framework, the [`<plaid-grid>` element](../web-table.md#the-plaid-grid-element) is the table as a tag.

## Next

With data in a database: [7. Server rows with Node](server-node.md) or [8. with PHP](server-php.md). Otherwise [9. Look, languages and phones](look.md).
