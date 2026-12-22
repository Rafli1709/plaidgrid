# @plaidgrid/dom

The ready-made web table of plaidgrid. It draws a `@plaidgrid/core` table as real HTML with no framework, so it works in a PHP page, a React app, Electron and Tauri. It is read-only in v1 and follows the W3C table pattern, not the grid pattern, so normal Tab order and a screen reader's table commands work. Below a width you choose it shows each row as a card instead, from the same core table and the same state.

Status: 0.x, not published. The wide table and the phone card view are built. The React wrapper and upgrading a server-paged printed table come in later steps.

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
  cardBelow: 640,                                   // cards below 640 px of the element's width (the default)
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
| `classes` | none | Extra class names for each part: `root`, `toolbar`, `search`, `input`, `filters`, `columns`, `selection`, `scroll`, `table`, `row`, `cell`, `footer`, `status`, `pager`, `button`, `cards`, `card`, `sheet` |
| `cardBelow` | `640` | Cards replace the table when the element is narrower than this many px; `0` turns cards off |
| `layout` | `'auto'` | `'table'` or `'cards'` forces one; `'auto'` follows the width |
| `cardHeading` | `3` | The heading level of each card's title (2 to 6), to fit the page's own headings |

`mount` returns `{ table, element, layout(), destroy() }`; `layout()` says which layout is on screen. `destroy()` drops its listeners and empties the element; the core table stays as it was.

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

## The phone card view

- **When cards show:** the switch follows the element's own width through a `ResizeObserver`, not the screen's, so a table in a narrow side panel gets cards too. Once laid out, the table needs 16 px less than `cardBelow` to turn into cards, so a scroll bar that comes or goes cannot flip it back and forth. Switching keeps the search, filters, sort, selection and page, and the focus moves to the same control in the other layout (a row's check box or open button), else to the bar.
- **What a card shows,** by each column's `priority`:

  | Priority | Place on the card |
  |---|---|
  | 1 | The heading: the first priority 1 column, any others after it on the same line; with none, the first column shown |
  | 2 | A label and value list (`<dl>`) under the heading, in column order |
  | 3 | Inside a "More" disclosure (`<details>`) at the bottom |
  | not set | 2 for the first three such columns shown after the heading, 3 for the rest |

  An empty value is left out of the card. Hidden columns stay hidden, and `render` and `valueLabels` work as in the table.
- **Markup:** the cards are a `<ul>` named by the caption, of `<li><article>` items, each labelled by its heading (`<h3>` unless `cardHeading` says otherwise). Each item carries `aria-setsize` and `aria-posinset`, so a screen reader says "21 of 133", not "21 of 40". With `onRowActivate` the heading is a button; the rest of the card is not one big tap target. The selection check box sits in the card's top corner and names the row ("Select INV-2026-0042").
- **The bar** above the cards holds the search box, Sort, Filters (with a count, "Filters (2)") and "Select all shown". Sort and Filters each open a native `<dialog>` shown as a bottom sheet. The sort sheet picks one column and its order, or the definition's default order; the filter sheet holds the same filter form as the table's menu. Nothing changes until Apply; Escape, Cancel, × and a tap on the backdrop close a sheet without a change, and the focus goes back to its button. Sorting starts the cards again from the first page.
- **Paging:** under cards the core switches to `'more'` paging (`setPagingMode`): a "Show more" button under the cards, with "40 of 133" beside it, adds the next page under the cards already shown. With server rows only the new page is asked for. The first new card takes the focus, so a keyboard or screen reader user goes on from there. Endless scrolling waits for v1.x. With `syncUrl`, Show more writes `page=2` and so on into the address, so a reload or a link shows the same cards and Back takes the last page away. With cards off (`cardBelow: 0` and no `layout`), the core's own paging mode is left alone.
- **Touch:** every tap target in the card layout, the sheets included, is at least 44 by 44 px; a check box counts by the label around it.

## Safety

Cell text is always set as text, never as HTML. A render function returns a DOM Node, and a string it returns is set as text; there is no option that takes an HTML string. A test fails if the source uses `innerHTML` or any other way to write HTML from a string.

## Upgrading a printed table: `enhance(table, options)`

Each `<th>` in the last head row names its column with `data-pg-col`; a column without it (an Actions column) is left out. Each body `<tr>` has `data-pg-id`. A cell's value is its `data-pg-value` when given (a raw number or `YYYY-MM-DD` beside formatted text), else its text; a `bool` reads `1`, `true`, `yes`, `on` and `0`, `false`, `no`, `off`. The printed cell's own content, such as a link, stays on screen. The printed table is hidden, not removed, and `destroy()` brings it back. An unknown `data-pg-col` throws. Taking over a server-paged table's pager links waits for the PHP adapter step.

## Look

`plaidgrid.css` styles the class names `pg-*` under `.pg`, through custom properties: `--pg-font`, `--pg-fg`, `--pg-bg`, `--pg-muted`, `--pg-border`, `--pg-accent`, `--pg-row-hover`, `--pg-selected`, `--pg-danger`, `--pg-gap`, `--pg-radius`, `--pg-max-height`. It has a dark set under `prefers-color-scheme: dark` and uses logical properties, so right-to-left pages work. `unstyled: true` leaves the CSS out, and `classes` adds your own class names to each part.

## Tests

- `npm test` runs the unit tests in happy-dom with Node's own test runner, the same runner as the core: markup and ARIA, sorting by mouse and keyboard, search timing, selection, filters, columns, paging and focus, server loading and errors, the address and Back, both languages, cell safety and `enhance`. `cards.test.ts` covers the card view: where each field goes, the switch by width, Show more and its focus, both sheets, selection, row activation, server rows and Indonesian.
- `npm run browser` builds the demo and runs it in real Chromium, Firefox and WebKit through Playwright: keyboard only (Tab, Enter, Shift+Enter, Space), focus, the address and Back, the sticky header, loading and errors, and an axe-core check (WCAG 2.2 AA and best practice) in light and dark, with each menu open, in Indonesian and in the error state. A second run opens the demo at phone size (390 by 844, with touch): the cards, 44 px tap targets, Show more by tap and its focus, the More disclosure, both sheets with axe checks, Escape, dark, Indonesian, the real Node server behind the cards, and turning sideways back into the table. It needs `npx playwright install chromium firefox webkit` once.

The spec asked for Vitest; the tests use Node's runner instead, like the core, so the repo keeps one test tool.
