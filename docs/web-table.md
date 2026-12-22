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

## Upgrading a printed table

`enhance(tableElement, { spec })` takes over a `<table>` the server already printed, with `data-pg-col` on each header cell and `data-pg-id` on each row:

- **All rows printed:** sorting, search, filters and paging then work in the page.
- **One page printed, the server paging:** with `data-pg-src`, `data-pg-total` and `data-pg-query` on the table (the adapters' `enhanceAttributes()` writes them), the printed page is shown without asking for it again and every later change asks the server for one page of JSON. The printed pager and search form (marked `data-pg-for`) are hidden once the web table is drawn.
- **If JavaScript fails,** the printed table, its links and its form keep working. If a load fails later, the error offers a link to the same view as a page the server prints.

## Accessibility

Real buttons and inputs, a caption, `aria-sort`, row headers that name each row's check box, a live status line, `aria-current` on the pager, and focus that stays put when parts are drawn again. The browser check runs axe-core (WCAG 2.2 AA rules) in Chromium, Firefox and WebKit, in light and dark, with every menu and sheet open, in both languages and at phone size. Automated checks find many problems but not all; a review with a screen reader is still worth doing for your own pages.

## Look

`plaidgrid.css` styles everything under `.pg` through custom properties (`--pg-fg`, `--pg-bg`, `--pg-accent`, `--pg-border`, `--pg-radius` and more), has a dark set under `prefers-color-scheme: dark`, and uses logical properties, so right-to-left pages work. `unstyled: true` leaves the class out; `classes` adds your own class names to each part.

## Safety

Cell text is always set as text, never as HTML. A render function returns a DOM Node; there is no option that takes an HTML string, and a test fails if the source writes HTML from a string.

Every option and attribute is listed in the [`@plaidgrid/dom` README](https://github.com/Rafli1709/plaidgrid/blob/main/packages/dom/README.md).
