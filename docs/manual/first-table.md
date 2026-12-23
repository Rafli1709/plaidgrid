---
title: Your first table
---

# 1. Your first table

Two ways, both short. Pick one:

- **[A. One HTML file](#a-one-html-file)**: nothing to install. Best for learning.
- **[B. In a project with a build tool](#b-in-a-project-with-a-build-tool)**: what you would do in a real app.

## A. One HTML file

### Step 1: make the file

Make a folder, and in it a file called `table.html`. Put this in it and save:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My invoices</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@plaidgrid/dom@0.1/plaidgrid.css">
  <script type="importmap">
    {
      "imports": {
        "@plaidgrid/core": "https://cdn.jsdelivr.net/npm/@plaidgrid/core@0.1/dist/index.js",
        "@plaidgrid/dom": "https://cdn.jsdelivr.net/npm/@plaidgrid/dom@0.1/dist/index.js"
      }
    }
  </script>
</head>
<body>
  <div id="invoices"></div>

  <script type="module">
    import { createTable, defineTable, localRows } from '@plaidgrid/core';
    import { mount } from '@plaidgrid/dom';

    // 1. Describe the columns.
    const definition = defineTable({
      v: 1,
      rowId: 'no',
      columns: [
        { id: 'no', title: 'Invoice', kind: 'text', sortable: true, searchable: true },
        { id: 'client', title: 'Client', kind: 'text', sortable: true, searchable: true },
        { id: 'due', title: 'Due', kind: 'date', sortable: true },
        { id: 'amount', title: 'Amount', kind: 'decimal', sortable: true },
      ],
    });

    // 2. The rows.
    const rows = [
      { no: 'INV-0001', client: 'CV Maju Bersama', due: '2026-02-02', amount: '6325000' },
      { no: 'INV-0002', client: 'Katering Dapur Ibu', due: '2026-02-05', amount: '825000' },
      { no: 'INV-0003', client: 'Studio Foto Cahaya', due: '2026-02-06', amount: '9350000' },
      { no: 'INV-0004', client: 'Percetakan Pelita', due: '2026-02-24', amount: '9575000' },
      { no: 'INV-0005', client: 'Warung Bu Sri', due: '2026-02-12', amount: '8575000' },
    ];

    // 3. Draw the table.
    const table = createTable({ spec: definition, source: localRows(rows) });
    mount(document.getElementById('invoices'), table, { caption: 'My invoices' });
  </script>
</body>
</html>
```

### Step 2: open it

Double-click `table.html`. It opens in your browser. (It needs the internet: the library is loaded from [jsDelivr](https://www.jsdelivr.com/), a free service that serves npm packages.)

You should see a table with a search box, a **Columns** button, check boxes, and headers you can click to sort. Try them.

### What each part does

| Part of the file | What it does |
|---|---|
| `<link rel="stylesheet" ...>` | The table's looks |
| `<script type="importmap">` | Tells the browser where `@plaidgrid/core` and `@plaidgrid/dom` are |
| `<div id="invoices">` | The empty box the table is drawn into |
| `defineTable(...)` | Checks your definition and stops with a clear message if something is wrong |
| `createTable(...)` | Holds the rows and the visitor's choices |
| `mount(element, table, { caption })` | Draws it. The `caption` is the table's title, and screen readers read it |

### Make it yours

Change the file, save, and reload the page.

1. **Show money as money.** In the `amount` column add `format: 'idr'`, and give `createTable` a language: `createTable({ spec: definition, source: localRows(rows), locale: 'id-ID' })`. You now see `Rp 6.325.000`.
2. **Add a column.** Add `{ id: 'paid', title: 'Paid', kind: 'bool' }` to `columns`, and `paid: true` or `paid: false` to each row. It shows Yes or No.
3. **Add a filter.** Add this next to `columns`:
   ```js
   filters: [{ name: 'min', column: 'amount', op: 'gte' }],
   ```
   A **Filters** button appears.
4. **Fewer rows per page.** Add `paging: { size: 2 }` next to `columns`. A pager appears.

> **If nothing shows:** press **F12** in the browser and look at the **Console** tab. It names what is wrong. See [When something goes wrong](troubleshooting.md).

## B. In a project with a build tool

This uses [Vite](https://vite.dev/). You need [Node.js](https://nodejs.org/) 20.19 or newer.

### Step 1: make the project

Open a terminal (on Windows: PowerShell) and run these one at a time:

```sh
npm create vite@latest invoices -- --template vanilla
cd invoices
npm install
npm install @plaidgrid/dom
```

If `npm create` asks questions, press Enter to accept the defaults.

### Step 2: write the code

Replace everything in `index.html` with:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>My invoices</title>
  </head>
  <body>
    <div id="invoices"></div>
    <script type="module" src="/src/main.js"></script>
  </body>
</html>
```

Replace everything in `src/main.js` with:

```js
import { createTable, defineTable, localRows } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import '@plaidgrid/dom/plaidgrid.css';

const definition = defineTable({
  v: 1,
  rowId: 'no',
  columns: [
    { id: 'no', title: 'Invoice', kind: 'text', sortable: true, searchable: true },
    { id: 'client', title: 'Client', kind: 'text', sortable: true, searchable: true },
    { id: 'amount', title: 'Amount', kind: 'decimal', sortable: true },
  ],
});

const rows = [
  { no: 'INV-0001', client: 'CV Maju Bersama', amount: '6325000' },
  { no: 'INV-0002', client: 'Katering Dapur Ibu', amount: '825000' },
  { no: 'INV-0003', client: 'Studio Foto Cahaya', amount: '9350000' },
];

const table = createTable({ spec: definition, source: localRows(rows) });
mount(document.getElementById('invoices'), table, { caption: 'My invoices' });
```

You can delete `src/counter.js`, `src/style.css` and other starter files if the template made them; nothing uses them now.

### Step 3: run it

```sh
npm run dev
```

Open the address it prints (usually <http://localhost:5173>). Save a file and the page updates by itself. When you are done, `npm run build` puts the finished site in `dist/`.

TypeScript works the same way: the packages include their type definitions.

## Next

[2. Describe your table](describe-your-table.md) explains every setting of the definition.
