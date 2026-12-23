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
| Show and move columns | `table.setColumnHidden('note', false)`, `table.moveColumn('amount', 0)`, `table.setColumnWidth('client', 240)` |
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

`rows` is `'page'` or `'matching'`; `formatted` writes numbers and dates as on screen; `bom` helps Excel read accents. [With a download button](../examples/csv-export.html).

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

```jsx
import { useEffect, useRef } from 'react';
import { createTable, defineTable, localRows } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import '@plaidgrid/dom/plaidgrid.css';

const definition = defineTable({
  v: 1,
  rowId: 'no',
  columns: [{ id: 'no', title: 'Invoice', kind: 'text', sortable: true, searchable: true }],
});

export function Invoices({ rows }) {
  const box = useRef(null);
  useEffect(() => {
    const table = createTable({ spec: definition, source: localRows(rows) });
    const ui = mount(box.current, table, { caption: 'Invoices' });
    return () => {
      ui.destroy();
      table.destroy();
    };
  }, [rows]);
  return <div ref={box} />;
}
```

Keep `rows` stable (from state, or `useMemo`), or the table is rebuilt on every render.

## In Vue

```html
<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { createTable, defineTable, localRows } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import '@plaidgrid/dom/plaidgrid.css';

const props = defineProps(['rows']);
const definition = defineTable({
  v: 1,
  rowId: 'no',
  columns: [{ id: 'no', title: 'Invoice', kind: 'text', sortable: true, searchable: true }],
});
const box = ref(null);
let ui;
onMounted(() => {
  const table = createTable({ spec: definition, source: localRows(props.rows) });
  ui = mount(box.value, table, { caption: 'Invoices' });
});
onBeforeUnmount(() => {
  ui.destroy();
  ui.table.destroy();
});
</script>

<template>
  <div ref="box"></div>
</template>
```

## Next

With data in a database: [7. Server rows with Node](server-node.md) or [8. with PHP](server-php.md). Otherwise [9. Look, languages and phones](look.md).
