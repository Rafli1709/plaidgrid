---
title: The web table
---

# The web table (`@plaidgrid/dom`)

The web table draws a core table as real HTML with no framework, so it works in a PHP page, a React or Vue app, Electron and Tauri. It is read-only in v0.1 and follows the W3C *table* pattern, not the *grid* pattern, so normal Tab order and a screen reader's table commands work. Below a width you choose it shows each row as a card instead, from the same table and the same state.

```ts
import { createTable, defineTable, localRows } from '@plaidgrid/core';
import { mount, enhance } from '@plaidgrid/dom';
import '@plaidgrid/dom/plaidgrid.css';

const table = createTable({ spec: defineTable(invoicesJson), source: localRows(invoices), locale: 'id-ID' });

const ui = mount(document.querySelector('#invoices'), table, {
  caption: 'Invoices',
  messages: 'id',                                      // 'en' (default), 'id', or your own strings
  syncUrl: true,                                       // the state lives in the address; Back works
  valueLabels: { status: { late: 'Terlambat' } },      // words for raw values, in cells and filters
  render: { status: (cell, row) => badge(cell.text) }, // returns a DOM Node; a string is set as text
  onRowActivate: (row) => open(row.id),
  cardBelow: 640,                                      // cards below 640 px of the element's own width
});
```

## What it draws

- A search box (searches 250 ms after typing stops, or on Enter).
- A Filters menu built from the definition: check boxes for allowed values, Any/Yes/No for yes-or-no, date inputs for dates. Nothing changes until Apply.
- A Columns menu to show, hide and move columns.
- A `<table>` with a caption, sort buttons in the headers (Shift adds a sort column), a row header per row, and a check box per row and for the page. When the whole page is picked and more rows match, it offers "Select all 133 matching rows".
- A live status line ("21–40 of 133"), a pager with the page window and page sizes.
- Loading and error states, with Try again.

## The card view

The switch follows the element's own width, so a table in a narrow side panel gets cards too. Each column's `priority` decides its place: `1` is the card's heading, `2` a label and value list, `3` behind "More details". A bar above the cards holds the search box, Sort and Filters, which open as bottom sheets, and "Select all shown". Paging becomes a Show more button with "40 of 133" beside it. Every tap target is at least 44 by 44 px. Switching layout keeps the search, filters, sort, selection, page and focus.

## Options of `mount(element, table, options)`

| Option | Default | What it does |
|---|---|---|
| `caption` | (needed) | The table's caption, which also names it for screen readers |
| `messages` | `'en'` | `'en'`, `'id'`, or your own words laid over English ([every key](manual/look.md#languages)) |
| `locale` | the browser's | For the numbers in the status line and pager; cells follow the core table's `locale` |
| `syncUrl` | `false` | Keeps the state in the address (one table per page); the address wins at the start, and Back works |
| `selectable` | `true` | A check box per row and one for the page |
| `filters` | `true` when the definition has filters | The filter form built from the definition |
| `columnsMenu` | `true` | The menu to show, hide and move columns |
| `pageSizes` | `[10, 20, 50, 100]` | Sizes to offer; the definition's size is added, none above its `maxSize` is kept |
| `render` | none | Per column, `(cell, row) => Node \| string`; a string is set as text |
| `valueLabels` | none | Per column, words for raw values, in cells and the filter form |
| `onRowActivate` | none | Makes each row's label cell a button; a click elsewhere on the row does the same |
| `unstyled` | `false` | Leaves out the `pg` class that `plaidgrid.css` styles under |
| `classes` | none | Extra class names for `root`, `toolbar`, `search`, `input`, `filters`, `columns`, `selection`, `scroll`, `table`, `row`, `cell`, `footer`, `status`, `pager`, `button`, `cards`, `card`, `sheet` |
| `cardBelow` | `640` | Cards below this width of the element, in px; `0` turns cards off |
| `layout` | `'auto'` | `'table'` or `'cards'` forces one |
| `cardHeading` | `3` | The heading level of each card's title, 2 to 6 |
| `fallbackLink` | `false` (`true` under `enhance` with server paging) | A link beside Try again to the same view as a page the server prints; `true`, or a function that gets the query |

`mount` returns `{ table, element, layout(), destroy() }`. `destroy()` drops its listeners and empties the element; the core table stays.

## Upgrading a printed table

`enhance(tableElement, { spec })` takes over a `<table>` the server already printed, with `data-pg-col` on each header cell and `data-pg-id` on each row:

- **All rows printed:** sorting, search, filters and paging then work in the page.
- **One page printed, the server paging:** with `data-pg-src`, `data-pg-total` and `data-pg-query` on the table (the adapters' `enhanceAttributes()` writes them), the printed page is shown without asking for it again and every later change asks the server for one page of JSON. The printed pager and search form (marked `data-pg-for`) are hidden once the web table is drawn.
- **If JavaScript fails,** the printed table, its links and its form keep working. If a load fails later, the error offers a link to the same view as a page the server prints.

`enhance` takes every option of `mount`, plus:

| Option | What it does |
|---|---|
| `spec` | The definition (needed) |
| `locale` | The core table's locale, for text order and formats |
| `caption` | Defaults to the printed `<caption>` |
| `server` | `{ url?, load?, total?, query? }`: the server paged the table. On by itself when the `<table>` has `data-pg-src` |
| `replaces` | More printed elements to hide while the web table is shown; those with `data-pg-for="<table id>"` are found by themselves |

| Attribute | On | What it holds |
|---|---|---|
| `data-pg-col` | a `<th>` of the last head row | The column id; a column without it is left out |
| `data-pg-id` | a `<tr>` of the body | The row id |
| `data-pg-value` | a `<td>` | The raw value behind formatted text |
| `data-pg-src`, `data-pg-total`, `data-pg-query` | the `<table>` | Where the JSON is, how many rows match, the printed page's query |
| `data-pg-for` | a pager or form | The table's id; hidden while the web table is shown |

## Accessibility

Real buttons and inputs, a caption, `aria-sort`, row headers that name each row's check box, a live status line, `aria-current` on the pager, and focus that stays put when parts are drawn again. The browser check runs axe-core (WCAG 2.2 AA rules) in Chromium, Firefox and WebKit, in light and dark, with every menu and sheet open, in both languages and at phone size. Automated checks find many problems but not all; a review with a screen reader is still worth doing for your own pages.

## Look

`plaidgrid.css` styles everything under `.pg` through custom properties (`--pg-fg`, `--pg-bg`, `--pg-accent`, `--pg-border`, `--pg-radius` and more), has a dark set under `prefers-color-scheme: dark`, and uses logical properties, so right-to-left pages work. `unstyled: true` leaves the class out; `classes` adds your own class names to each part.

## Safety

Cell text is always set as text, never as HTML. A render function returns a DOM Node; there is no option that takes an HTML string, and a test fails if the source writes HTML from a string.

Every option and attribute is listed in the [`@plaidgrid/dom` README](https://github.com/Rafli1709/plaidgrid/blob/main/packages/dom/README.md).
