---
title: Make cells your own
---

# 5. Make cells your own

## Numbers and dates

Give the column a `format` and the table a `locale`:

```js
{ id: 'amount', title: 'Amount', kind: 'decimal', format: 'idr' }
// ...
createTable({ spec: definition, source: localRows(rows), locale: 'id-ID' });   // Rp 6.325.000
```

| format | `1234.5` in `en-US` | in `id-ID` |
|---|---|---|
| `number` (the default for numbers) | 1,234.5 | 1.234,5 |
| `decimal2` | 1,234.50 | 1.234,50 |
| `idr` | IDR 1,235 | Rp 1.235 |
| `percent` (the value `0.256`) | 25.6% | 25,6% |
| `date` (the value `2026-12-24`) | Dec 24, 2026 | 24 Des 2026 |

Money in another currency? Write it yourself with `render`, below.

## Words for stored values

```js
mount(element, table, {
  caption: 'Invoices',
  valueLabels: { status: { late: 'Overdue', paid: 'Paid in full' } },
});
```

These words show in the cells and in the filter form. A cell you draw yourself gets the word as `cell.text` and the stored value as `cell.value`. The stored value stays the same everywhere else.

## Draw a cell yourself: `render`

`render` has one function per column id. It gets the cell (`value` and the formatted `text`) and the whole row, and returns a **DOM node** or a **string**:

```js
render: {
  email: (cell) => {
    const link = document.createElement('a');
    link.href = 'mailto:' + cell.value;
    link.textContent = cell.text;
    return link;
  },
  total: (cell, row) => (row.paid ? cell.text : cell.text + ' (unpaid)'),
  photo: (cell, row) => {
    const image = document.createElement('img');
    image.src = cell.value;
    image.alt = 'Photo of ' + row.name;
    image.width = 32;
    return image;
  },
}
```

[See badges, links and buttons](../examples/custom-cells.html).

> **Safety:** a string is always shown as text, never read as HTML, so a client named `<img onerror=...>` cannot run anything. Keep it that way: build nodes with `createElement` and `textContent`, and do not set `innerHTML` with row values.

A column that is not in your data, such as "Actions", can be drawn entirely by `render`. Define it like any column (`{ id: 'actions', title: 'Actions', kind: 'text' }`).

## Open a row

```js
mount(element, table, {
  caption: 'Invoices',
  onRowActivate: (row) => {
    location.href = '/invoices/' + row.id;
  },
});
```

The first column (or the first with `priority: 1`) becomes a button, so keyboard users can open rows too. [See it run](../examples/row-click.html).

## Next

[6. Use the table from code](from-code.md).
