---
title: Known limits
---

# Known limits

## Not built yet

- **Server rendering of the framework components:** on a server, [`<PlaidTable>`](react.md) and its [Vue, Svelte and Angular](frameworks.md) versions draw an empty box that fills in the browser; markup made with the React hook, the Vue composable or the Svelte store is drawn in full.
- **Editing** changes one cell, or one card's fields, at a time: no adding or deleting rows in the table, no changing many rows at once, and no checks beyond the column's kind, `allowed` and `required` (your `save` can refuse with a message).
- **Big data on one screen.** No row virtualization or cursor paging yet; a page holds at most `paging.maxSize` rows (default 100). In the browser, `localRows` reports `too_many_rows` above 20,000 rows (`memoryLimit`), pointing to server data.
- **Excel files** hold the visible columns as data, with a bold header: no colours, formulas or merged cells. With server rows, exporting every matching row asks the server page by page, so a very large table takes a while.
- **Kotlin and Android:** a column is dragged to another place in the Columns sheet, not by its header.
- **Dates** are days (`YYYY-MM-DD`), with no times or time zones.
- **A classic script file.** The packages are ES modules; load them with a bundler, or with an import map from a CDN (see [Getting started](getting-started.md#install)). There is no single-file `<script>` build yet.

## Choices to know

- **Printed cells under server paging.** When `enhance()` takes over a table the server paged, later pages come as JSON, so a link or badge the server printed in a cell is not kept; give a `render` function to draw it from the value. With every row printed, the printed cell content stays.
- **Selection with server rows.** "All matching" is kept as "all matching, except these ids". Use `getSelection()` to act on it on the server; the core cannot list ids it never loaded.
- **Search on a server** uses `LIKE '%text%'` across the searchable columns, which a normal index cannot speed up. On a big table, keep the searchable columns few, or put the search behind your own full-text index.

## Databases

In the browser, text compares by `Intl.Collator`: natural order (Item 2 before Item 10), ignoring capitals and accents. On a server the column's collation decides. Each adapter runs all the shared cases and skips, with a written reason, only these:

- **MySQL 8** with `utf8mb4_0900_ai_ci`: nothing skipped. That collation also ignores capitals in `eq` and `in` filters on text (`city=jakarta` finds Jakarta), where the browser does not.
- **PostgreSQL 16** (`und-x-icu`): 5 cases. `ILIKE` ignores capitals but not accents (`el` does not find Élodie), and the order puts `andre` before `André` where plaidgrid ties them.
- **SQLite:** 5 cases. `LIKE` ignores only ASCII capitals, the default order is by bytes, and decimals are stored as 8-byte floats, so store money as whole units or text when every digit matters.

A column with `"sortBy": "allowed"` sorts by its list, so its order is the same everywhere.

Natural text order, selection and CSV happen in the browser, so those cases are not run on a server.
