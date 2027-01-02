---
title: What visitors can do
---

# 4. What visitors can do

Everything here works as soon as your definition allows it. Turn parts off with options of `mount` (and `enhance`).

## Search

One box searches every column marked `searchable: true`. The words you type are looked for as **one piece** anywhere in the value, ignoring capitals and accents: `elan` finds `Élan Bakery`; `maju cv` does not find `CV Maju`. It searches 250 ms after you stop typing, or at once on <kbd>Enter</kbd>.

No searchable column, no box.

## Sorting

Click a header of a `sortable` column: first A to Z (or smallest first), then Z to A, then back to the default. <kbd>Shift</kbd>+click adds another column, up to `sort.maxColumns`. [See it run](../examples/default-order.html).

- Text sorts as people read it: `Item 2` before `Item 10`, capitals and accents ignored.
- Empty values go last, both ways.
- Rows that are equal keep the order of `rowId`.

## Filters

The **Filters** button opens a form made from your definition. Nothing changes until **Apply**, which also closes the form; **Reset** clears every field. A click elsewhere or <kbd>Escape</kbd> closes it without a change. All filled-in fields must match together. [See it run](../examples/filters.html), or [use your own controls](../examples/own-filter-controls.html).

How the form works is up to you. `filters` takes these settings, all of them optional:

```js
mount(element, table, {
  caption: 'Invoices',
  filters: {
    live: true,           // filter at each change, without an Apply button
    keepOpen: true,       // Apply leaves the form open
    layout: 'horizontal', // each filter on a line, its choices beside each other; 'vertical' is the default
    selectAll: true,      // a "Select all" above each list of check boxes (lists of up to 50 values)
  },
});
```

## Columns

The **Columns** menu shows, hides, moves and pins columns. Drag a column by its six dots, with a mouse, a pen or a finger. With the keyboard, the up and down arrows on the dots move it; or press the dots of one column and then those of the column whose place it should take. The last visible column cannot be hidden. [See it run](../examples/hidden-and-moved-columns.html).

With a mouse or a pen, a header can also be dragged to another place ([see it run](../examples/drag-columns.html)). A **pinned** column stays in place while a wide table scrolls sideways: pin it in the menu, or with `pin: 'start'` in the definition ([see it run](../examples/pinned-columns.html)).

## Selecting rows

A check box on each row, and one in the header for the whole page. When the whole page is picked and more rows match, **Select all N matching rows** appears, which covers every page. [Act on the selection](from-code.md#selected-rows).

## Editing

Columns marked `editable: true` in the definition get a pencil button on each cell (a double-click opens it too, when rows are not opened by a click). <kbd>Enter</kbd> saves and <kbd>Escape</kbd> leaves. On a phone card the pencil opens all the card's editable fields. [Save the changes](from-code.md#save-edits) with your own function. [See it run](../examples/editing.html).

## Pages

A pager with the page numbers and **Rows per page** (10, 20, 50 and 100, changeable with `pageSizes`). The status line says "21–40 of 133". [See it run](../examples/page-sizes.html).

## On a phone

When the table's own space is narrower than 640 px, each row becomes a card, with **Sort** and **Filters** sheets and a **Show more** button, or with `endless: true` the next cards load as you scroll. [See it run](../examples/phone-cards.html).

## Turning parts off

| Option of `mount` | Default | Effect of turning it off |
|---|---|---|
| `selectable: false` | on | no check boxes |
| `filters: false` | on, when the definition has filters | no Filters button |
| `columnsMenu: false` | on | no Columns button, no dragging |
| `dragColumns: false` | on, with the columns menu | headers cannot be dragged |
| `editing: false` | on, for `editable` columns | no pencil buttons |
| `pageSizes: []` | `[10, 20, 50, 100]` | no "Rows per page" (the definition's size is used) |
| `cardBelow: 0` | 640 | the table stays a table on phones |

Search and sorting follow the definition: leave out `searchable` or `sortable`. [See it run](../examples/features-on-off.html).

## With the keyboard and a screen reader

- <kbd>Tab</kbd> moves through the search box, menus, headers, check boxes and pager. <kbd>Enter</kbd> or <kbd>Space</kbd> presses.
- <kbd>Shift</kbd>+<kbd>Enter</kbd> on a header adds a sort column. <kbd>Escape</kbd> closes a sheet on a phone.
- The table has a caption, sort state is announced, each check box names its row, and the status line is read out when it changes. It follows the W3C *table* pattern, so a screen reader's table commands work.

## Next

[5. Make cells your own](cells.md).
