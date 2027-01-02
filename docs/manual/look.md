---
title: Look, languages and phones
---

# 9. Look, languages and phones

## Colours and spacing

`plaidgrid.css` reads CSS variables, so you change the look without touching its rules. Set them **on the table's element** (the one you pass to `mount`):

```css
#invoices {
  --pg-accent: #0f766e;   /* focus ring, current page, main button */
  --pg-radius: 12px;      /* rounder corners */
  --pg-gap: 0.5rem;       /* tighter spacing */
}
```

| Variable | Controls |
|---|---|
| `--pg-font` | font |
| `--pg-fg`, `--pg-bg` | text and background |
| `--pg-muted` | headers and status line |
| `--pg-border` | lines and frames |
| `--pg-accent` | focus ring, current page, main button |
| `--pg-row-hover`, `--pg-selected` | row under the pointer, ticked row |
| `--pg-danger` | errors |
| `--pg-gap`, `--pg-radius` | spacing, rounding |
| `--pg-max-height` | give it a height (such as `70vh`) and the rows scroll under a fixed header |

Dark mode follows the computer's setting. To change dark colours too, write them in `@media (prefers-color-scheme: dark)`. [Seven looks, live](../examples/theming.html).

## Your own CSS instead

```js
mount(element, table, {
  caption: 'Invoices',
  unstyled: true,                              // leave plaidgrid.css out
  classes: { table: 'table table-striped', button: 'btn btn-sm', input: 'form-control' },
});
```

With `unstyled`, keep these three rules in your CSS. Without them hidden parts show, screen-reader-only text appears, and a wide table scrolls the whole page:

```css
.pg-root [hidden] { display: none !important; }
.pg-root .pg-sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.pg-root .pg-scroll { overflow-x: auto; }
```

[See it run](../examples/your-own-css.html).

## Languages

```js
mount(element, table, {
  caption: 'Faktur',
  messages: 'id',     // 'en' (default), 'id', or your own words
  locale: 'id-ID',    // numbers in the status line and pager
});
createTable({ spec, source, locale: 'id-ID' });   // cells and text order
```

Column titles come from your definition and words for values from `valueLabels`.

To change some words, give only those; the rest stay English:

```js
messages: {
  search: 'Find an invoice',
  empty: 'Nothing matched.',
  shown: (from, to, total) => 'Invoices ' + from + ' to ' + to + ' of ' + total,
}
```

<details>
<summary>Every word you can change</summary>

| Key | English |
|---|---|
| `search` | Search |
| `empty`, `loading`, `error` | No matching rows · Loading… · The rows could not be loaded. |
| `retry`, `plainPage` | Try again · Open this view as a plain page |
| `shown(from, to, total)` | 1–20 of 133 |
| `selected(count)` | 3 selected |
| `selectRow(label)`, `selectPage` | Select INV-1 · Select all rows on this page |
| `selectAllMatching(total)`, `allSelected(total)` | Select all 133 matching rows · All 133 matching rows are selected. |
| `clearSelection` | Clear selection |
| `pages`, `previous`, `next`, `page(n)`, `perPage` | Pages · Previous page · Next page · Page 2 · Rows per page |
| `filters`, `filtersOn(count)` | Filters · Filters (2) |
| `apply`, `reset`, `selectAll`, `any`, `yes`, `no` | Apply · Reset · Select all · Any · Yes · No |
| `filter(title, op)` | the label of a filter field, such as "Due from" |
| `columns`, `move(title, place, of)`, `pin(title)` | Columns · Move Due (2 of 6) · Pin Due |
| `sort`, `sortBy`, `order`, `ascending`, `descending`, `defaultOrder` | Sort · Sort by · Order · Ascending · Descending · Default order |
| `sortedAsc`, `sortedDesc`, `sortOrder(n)` | sorted ascending · sorted descending · sort 2 |
| `cancel`, `close` | Cancel · Close |
| `showMore`, `shownOf(count, total)`, `more`, `selectShown` | Show more · 40 of 133 · More · Select all shown |
| `edit(column, row)`, `editRow(row)`, `save`, `saved`, `noValue` | Edit Due of INV-1 · Edit INV-1 · Save · Saved · (none) |
| `editError(code, kind, example)` | why a value was not taken, such as "This cannot be empty." |

</details>

**Right to left:** set `dir="rtl"` on the page or the element. The layout follows.

[See it run](../examples/languages.html).

## Phones

When the table's own box is narrower than 640 px, each row becomes a card, with **Sort** and **Filters** as bottom sheets and a **Show more** button. Set where each column goes with `priority`:

```js
{ id: 'no', title: 'Invoice', kind: 'text', priority: 1 },     // the card's title
{ id: 'client', title: 'Client', kind: 'text', priority: 2 },  // on the card
{ id: 'note', title: 'Note', kind: 'text', priority: 3 },      // under "More"
```

Without `priority`, the first column is the title, the next three show and the rest go under "More".

| Option of `mount` | What it does |
|---|---|
| `cardBelow: 640` | the width below which cards show; `0` turns cards off |
| `layout: 'cards'` or `'table'` | force one, whatever the width |
| `cardHeading: 3` | the heading level (2 to 6) of each card's title, to fit your page's headings |
| `endless: true` | the next cards load as the end of the list comes near |

[See it run](../examples/phone-cards.html), and try it on a real phone.

## Next

[10. When something goes wrong](troubleshooting.md).
