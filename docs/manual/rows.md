---
title: Give it rows
---

# 3. Give it rows

A row is a plain object whose property names are your column ids:

```js
{ no: 'INV-0001', client: 'Ann', due: '2026-02-02', amount: '6325000', paid: false }
```

Values may be missing (`null`, `undefined` or `''`): the cell is empty and the row sorts last. A row can hold more properties than the table shows; they are ignored.

There are three places rows can come from.

## Rows you have: `localRows`

When the rows are in your page, or you fetched them, the table sorts, searches, filters and pages them itself:

```js
const table = createTable({ spec: definition, source: localRows(rows) });
```

From a file or an API:

```js
const answer = await fetch('invoices.json');
const rows = await answer.json();   // [ { ... }, { ... } ]
const table = createTable({ spec: definition, source: localRows(rows) });
```

If the answer is `{ "data": [ ... ] }`, take the list out: `localRows(body.data)`. [See it run](../examples/rows-from-json.html).

This works well up to a few thousand rows. Above 20,000 the table reports `too_many_rows`, because every visitor would download them all: let the server page them instead.

### Columns that are not in the data

`read` tells the table how to get a column's value. Sorting and filters use it too:

```js
const table = createTable({
  spec: definition,          // has columns "total" and "days"
  source: localRows(rows),
  read: {
    total: (row) => row.price * row.quantity,
    days: (row) => Math.round((Date.parse(row.due) - Date.now()) / 86400000),
  },
});
```

[See it run](../examples/column-types.html).

### Changing rows

`localRows` keeps your array, not a copy. Change the array, then tell the table:

```js
rows.push({ no: 'INV-0099', client: 'New', amount: '1000' });
table.refresh();
```

[See it run](../examples/change-rows.html).

## Rows a server sends: `remoteRows`

For many rows, the server does the searching, sorting and paging, and sends one page at a time:

```js
const table = createTable({
  spec: definition,
  source: remoteRows({
    load: async (query, signal) => {
      const answer = await fetch('/api/invoices?' + query, { signal });
      if (!answer.ok) throw new Error('The server answered ' + answer.status);
      return answer.json();   // { rows, total, page, perPage }
    },
  }),
});
```

`query` is the visitor's choices as text (`q=ann&sort=-amount&page=2`). `signal` cancels a request that a newer one replaced. Chapters [7 (Node)](server-node.md) and [8 (PHP)](server-php.md) write the server side. [See it run](../examples/server-rows.html).

## A table your page already has: `enhance`

If a `<table>` is already in the page, printed by your server or written by hand, you do not need to move the rows into JavaScript. Mark the columns and rows, then call `enhance`:

```html
<table id="invoices">
  <caption>Invoices</caption>
  <thead>
    <tr><th data-pg-col="no">Invoice</th><th data-pg-col="amount">Amount</th></tr>
  </thead>
  <tbody>
    <tr data-pg-id="INV-0001"><td>INV-0001</td><td data-pg-value="6325000">Rp 6.325.000</td></tr>
  </tbody>
</table>
```

```js
import { defineTable } from '@plaidgrid/core';
import { enhance } from '@plaidgrid/dom';

enhance(document.getElementById('invoices'), { spec: definition });
```

| Attribute | Where | What it does |
|---|---|---|
| `data-pg-col` | each `<th>` of the last header row | Says which column it is. A column without it is left out |
| `data-pg-id` | each `<tr>` of the body | The row's id |
| `data-pg-value` | a `<td>`, when its text is formatted | The raw value used for sorting and filtering |

Without JavaScript the plain table is still there. [See it run](../examples/printed-table.html). When your server prints only one page at a time, see [a page PHP prints](server-php.md#a-page-php-prints).

## Next

[4. What visitors can do](features.md).
