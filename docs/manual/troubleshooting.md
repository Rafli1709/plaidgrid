---
title: When something goes wrong
---

# 10. When something goes wrong

**First, look at the Console.** Press **F12** (on a Mac, <kbd>⌥</kbd><kbd>⌘</kbd><kbd>I</kbd>) and open the **Console** tab. Most problems name themselves there. For server rows, the **Network** tab shows each request and what the server answered.

## Nothing shows

| You see | Why | Fix |
|---|---|---|
| `Failed to resolve module specifier "@plaidgrid/core"` | The browser does not know where the packages are | Add the [import map](first-table.md#step-1-make-the-file), before the first `<script type="module">`, or use a build tool |
| `mount needs an element` | `getElementById` found nothing | The id must match, and the `<script>` must run after the element (a `type="module"` script does) |
| `mount needs options.caption` | No caption | Pass `{ caption: 'Invoices' }` |
| A CORS error for a file | The page was opened from a file and fetches another file | Serve the folder: `npx serve` or `php -S localhost:8000` |
| `The package "@plaidgrid/dom" ... could not be resolved` (build tool) | Not installed | `npm install @plaidgrid/dom` |

## The definition is refused

`defineTable` stops with the field and the reason, such as `columns[2].kind: must be one of text, int, decimal, date, bool`. Fix that line. See [describe your table](describe-your-table.md#when-the-definition-is-wrong).

## The table looks or behaves wrong

| You see | Why | Fix |
|---|---|---|
| No search box | No column has `searchable: true` | Add it to a text column |
| A header does not sort | The column has no `sortable: true` | Add it |
| No Filters button | The definition has no `filters`, or `filters: false` | Add filters |
| Numbers show as text, or sort oddly | Values like `'1,000'` or `'Rp 500'` | Give plain numbers: `'1000'`, `500` |
| Dates show as typed | Values like `'24/12/2026'` | Give `'2026-12-24'` |
| Selecting one row ticks two | Two rows share the `rowId` value | Use a unique column |
| Rows jump between pages | `rowId` values are missing or repeated | The same |
| Money shows `IDR 150,000` instead of `Rp 150.000` | No locale | `createTable({ ..., locale: 'id-ID' })` |
| Extra words like "sort 2" appear, or the page scrolls sideways | `unstyled: true` without the [three needed rules](look.md#your-own-css-instead) | Add them |
| The table turns into cards in a narrow column | It is narrower than 640 px | `cardBelow: 0`, or a smaller number |
| Your CSS variables do nothing | They are set on a parent | Set them on the table's own element |

## Server rows

| You see | Why | Fix |
|---|---|---|
| "The rows could not be loaded" | `load` threw, or the answer is not the right shape | Look in the Network tab; the answer is `{ rows, total, page, perPage }` |
| `The server answer has no rows list` | The server sent HTML or an error, not JSON | Open the request's answer; often a PHP warning before the JSON |
| A filter has no effect | The server does not get the query string | Pass the raw query string to `readQuery` / `read` |
| Cells are empty | The `SELECT` columns are not named like the column ids | Alias them: `SELECT customer_name AS client` |
| `No filter named "x" in this table` | A typo in `setFilter` | Use the filter's `name` from the definition |
| `This table has no searchable column` | `setSearch` on a table without search | Mark a column `searchable` |

## What was left out: `view().problems`

A wrong value from the address or a server query is never an error; it is left out and listed with a `code`:

| Code | When |
|---|---|
| `bad_value` | not a value of the column's kind |
| `not_allowed` | not one of the column's `allowed` values |
| `too_long` | text over the limit |
| `too_many` | more than 50 values in an `in` filter |
| `bad_sort`, `bad_page`, `bad_per_page` | nonsense in `sort`, `page`, `per_page`; the default is used |
| `per_page_capped` | `per_page` above `paging.maxSize` |
| `too_many_rows` | more than 20,000 rows in the browser: use [server rows](rows.md#rows-a-server-sends-remoterows) |

## Still stuck?

Make the smallest page that shows the problem and [open an issue](https://github.com/Rafli1709/plaidgrid/issues) with it, the version, the browser and the message from the Console.

## Next

[11. Coming from DataTables](from-datatables.md).
