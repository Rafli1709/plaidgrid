# @plaidgrid/dom

The ready-made web table of plaidgrid. It draws a `@plaidgrid/core` table as real HTML with no framework, so it works in a PHP page, a React app, Electron and Tauri. It is read-only in v1 and follows the W3C table pattern, not the grid pattern, so normal Tab order and a screen reader's table commands work.

Status: 0.x, not published. This step is the wide table layout. The phone card view (`cardBelow`, `layout`), the React wrapper and upgrading a server-paged printed table come in later steps.

```ts
import { createTable, defineTable, localRows } from '@plaidgrid/core';
import { mount, enhance } from '@plaidgrid/dom';
import '@plaidgrid/dom/plaidgrid.css';

const table = createTable({ spec: defineTable(invoicesJson), source: localRows(invoices), locale: 'id-ID' });

// 1. Build from a core table
const ui = mount(document.querySelector('#invoices'), table, {
  caption: 'Invoices',
  messages: 'id',                                   // 'en' (default), 'id', or your own strings over English
  syncUrl: true,                                    // the state lives in the address; Back restores the view before
  valueLabels: { status: { late: 'Terlambat' } },   // words for values, in cells and in the filter form
  render: { status: (cell, row) => badge(cell.text) },  // must return a Node; a string is set as text
  onRowActivate: (row) => open(row.id),
});

// 2. Upgrade a <table> a PHP page already printed
enhance(document.querySelector('table.invoices'), { spec: invoicesJson });
```

## Options of `mount(element, table, options)`

| Option | Default | What it does |
|---|---|---|
| `caption` | (needed) | The table's caption, which also names it for screen readers |
| `messages` | `'en'` | `'en'`, `'id'`, or a partial object laid over English |
| `locale` | the browser's | For the numbers in the status line and pager; cells follow the core table's own locale |
| `syncUrl` | `false` | Keeps the state in the address (one table per page). Each change adds a history entry; typing in the search box adds one entry and then replaces it. Other parameters in the address are kept. When it is on, the address wins at mount |
| `selectable` | `true` | A check box per row and one for the page |
| `filters` | `true` when the definition has filters | A filter form built from the definition |
| `columnsMenu` | `true` | A menu to show, hide and move columns |
| `pageSizes` | `[10, 20, 50, 100]` | Sizes to offer; the definition's own size is added, and none above its `maxSize` is kept |
| `render` | none | Per column: `(cell, row) => Node \| string` |
| `valueLabels` | none | Per column: words for raw values |
| `onRowActivate` | none | Makes each row's label cell a button; a click elsewhere on the row does the same |
| `unstyled` | `false` | Leaves out the `pg` class that `plaidgrid.css` styles under |
| `classes` | none | Extra class names for each part: `root`, `toolbar`, `search`, `input`, `filters`, `columns`, `selection`, `scroll`, `table`, `row`, `cell`, `footer`, `status`, `pager`, `button` |

`mount` returns `{ table, element, destroy() }`. `destroy()` drops its listeners and empties the element; the core table stays as it was.

## What the markup holds

- A search box of type search with a visible label. It searches 250 ms after typing stops, or at once on Enter.
- A Filters menu (`<details>`) with a form built from the definition: `in` on a column with allowed values is a check box per value, `eq` on one is a choice list, a `bool` is Any, Yes or No, a date is a date input, and the rest are text inputs (an `in` typed as text is a comma list). Nothing changes until Apply; Reset clears every filter. The summary counts the filters that are on, and a value the core turned down marks its field `aria-invalid`.
- A Columns menu: a check box per column to show or hide it, and buttons to move it up or down. The last shown column cannot be hidden. Disabled buttons use `aria-disabled`, so the focus is never lost.
- A `<table>` with a `<caption>` and a `<colgroup>` carrying each column's width. Each sortable header holds a `<button>`; Shift-click or Shift+Enter adds a sort column. `aria-sort` goes on the first sort column only, as ARIA asks; the second and third say their place in hidden text ("sorted ascending, sort 2").
- Each row's label cell is a `<th scope="row">`: the first priority 1 column shown, else the first column shown. It names the row's check box ("Select Ann Lee") and holds the button when `onRowActivate` is set.
- A selection column: a check box per row, and one for the page that shows the mixed state when some rows on the page are picked. When the whole page is picked and more rows match, a bar offers "Select all 133 matching rows"; it also offers Clear selection.
- A status line with `aria-live="polite"`, such as "21–40 of 133 · 2 selected" or "No matching rows".
- A pager in `<nav aria-label="Pages">` with the page window, `aria-current="page"` on the current page, and a page size choice. When a page number leaves the window, the focus moves to the current page.
- While loading, the table has `aria-busy="true"` and keeps the old rows, dimmed. A failed load shows a message with `role="alert"` and a Try again button.
- A sticky header (`position: sticky`). It sticks inside the table's box, so give the box a height with `--pg-max-height` (for example `70vh`) to keep the header in view on long pages.
- Every part that is drawn again keeps the focus where it was: a sort button, a row check box, a pager button, a column's move button.

## Safety

Cell text is always set as text, never as HTML. A render function returns a DOM Node, and a string it returns is set as text; there is no option that takes an HTML string. A test fails if the source uses `innerHTML` or any other way to write HTML from a string.

## Upgrading a printed table: `enhance(table, options)`

Each `<th>` in the last head row names its column with `data-pg-col`; a column without it (an Actions column) is left out. Each body `<tr>` has `data-pg-id`. A cell's value is its `data-pg-value` when given (a raw number or `YYYY-MM-DD` beside formatted text), else its text; a `bool` reads `1`, `true`, `yes`, `on` and `0`, `false`, `no`, `off`. The printed cell's own content, such as a link, stays on screen. The printed table is hidden, not removed, and `destroy()` brings it back. An unknown `data-pg-col` throws. Taking over a server-paged table's pager links waits for the PHP adapter step.

## Look

`plaidgrid.css` styles the class names `pg-*` under `.pg`, through custom properties: `--pg-font`, `--pg-fg`, `--pg-bg`, `--pg-muted`, `--pg-border`, `--pg-accent`, `--pg-row-hover`, `--pg-selected`, `--pg-danger`, `--pg-gap`, `--pg-radius`, `--pg-max-height`. It has a dark set under `prefers-color-scheme: dark` and uses logical properties, so right-to-left pages work. `unstyled: true` leaves the CSS out, and `classes` adds your own class names to each part.

## Tests

- `npm test` runs the unit tests in happy-dom with Node's own test runner, the same runner as the core: markup and ARIA, sorting by mouse and keyboard, search timing, selection, filters, columns, paging and focus, server loading and errors, the address and Back, both languages, cell safety and `enhance`.
- `npm run browser` builds the demo and runs it in real Chromium, Firefox and WebKit through Playwright: keyboard only (Tab, Enter, Shift+Enter, Space), focus, the address and Back, the sticky header, loading and errors, and an axe-core check (WCAG 2.2 AA and best practice) in light and dark, with each menu open, in Indonesian and in the error state. It needs `npx playwright install chromium firefox webkit` once.

The spec asked for Vitest; the tests use Node's runner instead, like the core, so the repo keeps one test tool.
