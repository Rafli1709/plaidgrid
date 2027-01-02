---
title: Describe your table
---

# 2. Describe your table

The **definition** is a plain object that says what the table has and what a visitor may do with it. Anything not in it is ignored. Your browser code and your server can read the same file, so both agree.

## A full definition, with comments

```js
const definition = defineTable({
  v: 1,                 // the format version: always 1
  rowId: 'no',          // a column whose value is different on every row
  columns: [
    { id: 'no', title: 'Invoice', kind: 'text', sortable: true, searchable: true, priority: 1 },
    { id: 'client', title: 'Client', kind: 'text', sortable: true, searchable: true },
    { id: 'status', title: 'Status', kind: 'text', allowed: ['draft', 'sent', 'paid', 'late'], sortable: true },
    { id: 'due', title: 'Due', kind: 'date', sortable: true },
    { id: 'amount', title: 'Amount', kind: 'decimal', sortable: true, format: 'idr' },
    { id: 'note', title: 'Note', kind: 'text', searchable: true, hidden: true },
  ],
  search: { name: 'q', maxLength: 100 },        // optional: these are the defaults
  filters: [
    { name: 'status', column: 'status', op: 'in' },
    { name: 'due_from', column: 'due', op: 'gte' },
    { name: 'min_amount', column: 'amount', op: 'gte' },
  ],
  sort: { default: '-due', maxColumns: 3 },     // latest due date first
  paging: { size: 20, maxSize: 100 },
});
```

## The columns

Each column needs three things:

| Setting | What it is |
|---|---|
| `id` | The name of the value in your rows. Letters, digits and `_`, not starting with a digit, at most 64 |
| `title` | What the header says |
| `kind` | What the value is: `text`, `int`, `decimal`, `date` or `bool` |

And may have:

| Setting | What it does |
|---|---|
| `sortable: true` | A visitor can click the header to sort |
| `searchable: true` | The search box looks in this column (text columns only) |
| `format` | How the value is shown: `number`, `decimal2`, `idr` or `percent` for numbers; `date` for dates; `plain` for no formatting |
| `align` | `'start'`, `'center'` or `'end'`. Numbers default to `end` |
| `allowed` | For text: the only values a filter accepts. The web table offers them as check boxes |
| `sortBy: 'allowed'` | Sorts in the order of the `allowed` list, such as low, medium, high, and not by the letters |
| `hidden: true` | Hidden at first; the Columns menu can show it |
| `priority` | For the phone card: `1` is the card's title, `2` is on the card, `3` is under "More" |
| `width` | Width in pixels |
| `dbColumn` | Server only: the column's name in the database, when it differs from `id` (`'name'` or `'table.name'`) |
| `editable: true` | A visitor can change it, see [editing](features.md#editing). Not the `rowId` column |
| `required: true` | An editable column that cannot be left empty |
| `pin` | `'start'` or `'end'`: stays in place while a wide table scrolls sideways |

The kinds matter for sorting and filtering, so pick the right one:

| kind | Good values | Wrong values (shown as they are, sorted last) |
|---|---|---|
| `text` | `'Ann'` | |
| `int` | `42`, `'42'` | `'4,200'`, `'42 kg'` |
| `decimal` | `12.5`, `'12.50'`, `'-3'` | `'Rp 12'`, `'1.000,50'` |
| `date` | `'2026-12-24'`, a JavaScript `Date` | `'24/12/2026'`, `'Dec 24'` |
| `bool` | `true`, `false`, `1`, `0`, `'yes'`, `'no'` | `'maybe'` |

## rowId

`rowId` names a column of kind `int` or `text` whose value is **different on every row**: an id, an invoice number, an email. Selection is remembered by it, and it breaks ties when sorting, so rows never jump between pages. If two rows share a value, selecting one selects both.

## Filters

```js
filters: [{ name: 'min_amount', column: 'amount', op: 'gte' }]
```

- `name` is the word that appears in the address and on the server (`?min_amount=1000`). It cannot be `sort`, `page`, `per_page` or the search's name.
- `column` is a column id.
- `op` is how to compare:

| op | Meaning | For |
|---|---|---|
| `eq` | equal to | every kind |
| `in` | one of several values | text, int, decimal, date |
| `gt`, `gte`, `lt`, `lte` | more than, at least, less than, at most | int, decimal, date |
| `contains` | has the text anywhere | text |
| `starts` | starts with the text | text |

Without `filters`, there is no Filters button.

## Sorting and pages

```js
sort: { default: '-due,client', maxColumns: 3 },
paging: { size: 20, maxSize: 100 },
```

- `default` is the order at the start. A minus means biggest or newest first. A comma adds a second column.
- `maxColumns` is how many columns a visitor may sort by at once (3 if you leave it out).
- `size` is the rows per page at the start (20), `maxSize` the most anyone may ask for (100).

## Keep it in a file

When your server reads the definition too, save it as JSON, for example `invoices.table.json` (JSON needs double quotes and no comments):

```json
{
  "v": 1,
  "rowId": "no",
  "columns": [
    { "id": "no", "title": "Invoice", "kind": "text", "sortable": true, "searchable": true },
    { "id": "client", "title": "Client", "kind": "text", "sortable": true, "searchable": true },
    { "id": "amount", "title": "Amount", "kind": "decimal", "sortable": true }
  ]
}
```

Load it in the browser:

```js
const definition = defineTable(await (await fetch('invoices.table.json')).json());
// or, with Vite or another bundler:
import json from './invoices.table.json';
const definition = defineTable(json);
```

## When the definition is wrong

`defineTable` stops at once and names the field. Examples:

| Message | Fix |
|---|---|
| `v: must be 1 (this is plaidgrid format v1)` | Add `v: 1` |
| `columns[0].sortabel: is not a field of a plaidgrid v1 definition` | A typo: `sortable` |
| `rowId: must name one of the columns` | `rowId` must be a column's `id` |
| `columns[0].searchable: only a text column can be part of the search` | Search looks in text only |
| `filters[0].op: contains needs a text column, not int` | Use `gte`, `eq`, and so on for numbers |
| `filters[0].name: "sort" is used by the table itself (sort, page, per_page)` | Give the filter another name |

The full list of settings is in the [definition reference](../definition.md).

## Next

[3. Give it rows](rows.md).
