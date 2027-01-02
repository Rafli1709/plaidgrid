---
title: The web table
---

# The web table (`@plaidgrid/dom`)

The web table draws a core table as real HTML with no framework, so it works in a PHP page, a React or Vue app, Electron and Tauri. It follows the W3C *table* pattern, not the *grid* pattern, so normal Tab order and a screen reader's table commands work, and columns marked `editable` can be changed in place (since 0.3). Below a width you choose it shows each row as a card instead, from the same table and the same state.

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

## Editing

A column with `"editable": true` in the [definition](definition.md#editing) gets an edit button (a pencil) in each of its cells; a double-click opens it too, when rows are not opened by a click. The cell turns into a field: a list for `allowed` values and yes-or-no, a date field, or a text field where numbers are typed the way the locale writes them (and a percent column as a percent). Enter saves and Escape leaves; a wrong value stays in the field with what is wrong below it. On a phone card the pencil opens a sheet with all the card's editable fields, and only the changed ones are saved.

With rows in the page, the change shows at once. Give `save` to the core table (or to `enhance`) to store it: it gets `{ id, changes, row }` with typed values (numbers, booleans, `YYYY-MM-DD` dates, `null`), and a rejected promise keeps the field open with your message. Rows from a server can only be edited with `save`.

```ts
const table = createTable({
  spec,
  source: remoteRows({ load }),
  save: async ({ id, changes }) => {
    const res = await fetch('/api/invoices/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, changes }) });
    if (!res.ok) throw new Error('Could not save');
  },
});
mount(element, table, { caption: 'Invoices', canEdit: (row, column) => row.status !== 'paid' });
```

`canEdit` only chooses what the screen offers. **The server must still check who may change which row and column**, and protect the request against cross-site forgery as it does any other change; see [Saving edits](servers.md#saving-edits).

## Pinned columns and dragging

A column with `"pin": "start"` or `"end"` stays in place while a wide table scrolls sideways; the columns menu has a pin button for each column, and `table.setColumnPinned(id, 'start' | 'end' | null)` does it from code. When pinned columns would cover most of a narrow table, they scroll with the rest. Cells wrap their text before a table grows wider than its box (a `width` is a wish, not a minimum), so for a table that should scroll sideways, keep cells on one line: `#invoices tbody { white-space: nowrap; }`.

A column header can be dragged with a mouse or a pen to another place (Escape cancels). `dragColumns: false` turns that off. In the columns menu each column has a six-dot handle that is dragged with anything, a finger too; the up and down arrow keys work on it, and so does pressing one handle and then the one whose place it should take. A column moves among those of its own kind: pinned at the start, not pinned, or pinned at the end.

## The filter form

`filters` is `true`, `false`, or how the form works, every setting optional:

| Setting | Default | What it does |
|---|---|---|
| `live` | `false` | Filters at each change, text after a short pause, without an Apply button |
| `keepOpen` | `false` | Apply leaves the menu open. Else it closes, unless a value could not be used |
| `layout` | `'vertical'` | `'vertical'`: each filter is a column with its choices under each other. `'horizontal'`: each is a line |
| `selectAll` | `false` | A "Select all" above each list of check boxes. A filter takes at most 50 values, so a longer list gets none |

"Select all" filters by every value in the list, so a row with an empty value is left out; **Reset** shows every row.

## Endless cards

With `endless: true`, the card view loads the next cards as the end of the list comes near, without pressing Show more; the button stays for those who prefer it.

## The `<plaid-grid>` element

For a page that writes its table in HTML, `@plaidgrid/dom/element` defines a custom element. Its settings are attributes; the definition and the rows are JSON in `<script>` children, or properties set from script.

```html
<plaid-grid caption="Invoices" locale="id-ID" messages="id">
  <script type="application/json" data-pg="definition">{ "v": 1, "rowId": "no", "columns": [ { "id": "no", "title": "No", "kind": "text" } ] }</script>
  <script type="application/json" data-pg="rows">[ { "no": "INV-001" } ]</script>
</plaid-grid>
<script type="module">import '@plaidgrid/dom/element';</script>
```

| Attribute | What it does |
|---|---|
| `caption` | The table's caption |
| `src` | Rows from a server: the address that answers in [format v1](query-format.md) |
| `locale`, `messages` | As `mount`'s, `messages` being `en` or `id` |
| `selectable`, `filters`, `columns-menu`, `editing`, `drag-columns` | `"false"` turns it off |
| `sync-url`, `endless`, `unstyled` | Present turns it on |
| `filter-live`, `filter-keep-open`, `filter-select-all`, `filter-layout` | [The filter form](#the-filter-form): the first three turn on when present, the last is `vertical` or `horizontal` |
| `open-rows` | Rows open on a click and send `plaidgrid:activate` |
| `card-below`, `layout`, `page-sizes`, `card-heading` | As `mount`'s; `page-sizes="10,50"` |

Properties: `definition`, `rows` (new rows keep the search, sort, page and selection), `load`, `save`, `canEdit`, `render`, `valueLabels`, `messages`, `update()`, and `table`, the core table. It sends `plaidgrid:ready`, `plaidgrid:change` (`{ query }`), `plaidgrid:selection`, `plaidgrid:edit` and `plaidgrid:activate`, which bubble. Importing the file defines the element; `definePlaidGrid(window, name)` defines it under another name. Put `plaidgrid.css` on the page as usual.

## Options of `mount(element, table, options)`

| Option | Default | What it does |
|---|---|---|
| `caption` | (needed) | The table's caption, which also names it for screen readers |
| `messages` | `'en'` | `'en'`, `'id'`, or your own words laid over English ([every key](manual/look.md#languages)) |
| `locale` | the browser's | For the numbers in the status line and pager; cells follow the core table's `locale` |
| `syncUrl` | `false` | Keeps the state in the address (one table per page); the address wins at the start, and Back works |
| `selectable` | `true` | A check box per row and one for the page |
| `filters` | `true` when the definition has filters | The filter form built from the definition, or [how it works](#the-filter-form) |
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
| `editing` | `true` | Edit buttons on editable columns ([Editing](#editing)) |
| `canEdit` | all | `(row, columnId) => boolean`: which cells the screen offers to edit |
| `onEdit` | none | Called after a change is stored |
| `dragColumns` | the value of `columnsMenu` | Moving a column by dragging its header |
| `endless` | `false` | Cards load the next ones as the end comes near |

`mount` returns `{ table, element, layout(), redraw(), destroy() }`. `redraw()` draws the rows again, such as after what `canEdit` or `render` depend on has changed; `destroy()` drops its listeners and empties the element, and the core table stays.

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
| `save` | Stores a change ([Editing](#editing)); needed to edit a table the server paged |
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
