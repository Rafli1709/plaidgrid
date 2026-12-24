---
title: Getting started
---

# Getting started

The three common setups on one page. For the same steps one at a time, with more explanation, follow the [manual](manual/index.md).

## Install

```sh
npm install @plaidgrid/dom          # the web table; it brings @plaidgrid/core
npm install @plaidgrid/server       # the Node adapter, on your server
composer require plaidgrid/plaidgrid  # the PHP adapter, PHP 8.1+ with mbstring
```

The npm packages are plain ES modules with type files, for browsers, Node 20+, Bun and Deno, with no runtime dependencies besides the core. Without a bundler, an import map can load them straight from a CDN that serves npm files:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@plaidgrid/dom@0.2/plaidgrid.css">
<script type="importmap">
  {
    "imports": {
      "@plaidgrid/core": "https://cdn.jsdelivr.net/npm/@plaidgrid/core@0.2/dist/index.js",
      "@plaidgrid/dom": "https://cdn.jsdelivr.net/npm/@plaidgrid/dom@0.2/dist/index.js"
    }
  }
</script>
<script type="module">
  import { createTable, defineTable, localRows } from '@plaidgrid/core';
  import { mount } from '@plaidgrid/dom';
  // ...
</script>
```

The PHP adapter also works without Composer: copy `packages/php` into your project and `require 'plaidgrid/autoload.php'`.

## 1. Define the table

A definition is plain JSON, so the browser and the server can read the same file. It names the columns, what a visitor may search, filter and sort by, and the page sizes. Anything a visitor asks for that the definition does not name is ignored.

```json
{
  "v": 1,
  "rowId": "no",
  "columns": [
    { "id": "no", "title": "Invoice", "kind": "text", "sortable": true, "searchable": true, "priority": 1 },
    { "id": "client", "title": "Client", "kind": "text", "sortable": true, "searchable": true },
    { "id": "status", "title": "Status", "kind": "text", "allowed": ["draft", "sent", "paid", "late"], "sortable": true },
    { "id": "due", "title": "Due", "kind": "date", "sortable": true, "format": "date" },
    { "id": "amount", "title": "Amount", "kind": "decimal", "sortable": true, "align": "end", "format": "idr" }
  ],
  "filters": [
    { "name": "status", "column": "status", "op": "in" },
    { "name": "due_from", "column": "due", "op": "gte" },
    { "name": "min_amount", "column": "amount", "op": "gte" }
  ],
  "sort": { "default": "-due" },
  "paging": { "size": 20, "maxSize": 100 }
}
```

Save it as `invoices.table.json`. [The table definition](definition.md) lists every field.

## 2a. All the rows in the browser

When the rows are already in the page (up to a few thousand), the core sorts, searches, filters and pages them itself:

```ts
import { createTable, defineTable, localRows } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import '@plaidgrid/dom/plaidgrid.css';
import invoicesJson from './invoices.table.json' with { type: 'json' };

const table = createTable({ spec: defineTable(invoicesJson), source: localRows(invoices), locale: 'en-US' });
mount(document.getElementById('invoices')!, table, { caption: 'Invoices', syncUrl: true });
```

## 2b. Rows from a Node server

The browser sends the table's state as a query string; the server reads it with the same rules and answers one page.

```ts
// browser
import { createTable, defineTable, remoteRows } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';

const table = createTable({
  spec: defineTable(invoicesJson),
  source: remoteRows({ load: async (query, signal) => (await fetch('/api/invoices?' + query, { signal })).json() }),
});
mount(document.getElementById('invoices')!, table, { caption: 'Invoices' });
```

```ts
// server (any framework; this is Fastify with mysql2)
import { defineTable } from '@plaidgrid/core';
import { readQuery, sqlPieces, respond } from '@plaidgrid/server';

const spec = defineTable(invoicesJson);
fastify.get('/api/invoices', async (req) => {
  const query = readQuery(spec, req.raw.url.split('?')[1] ?? '');
  const sql = sqlPieces(spec, query, { dialect: 'mysql' }); // where, values, orderBy, limit, offset
  const where = sql.where ? ' WHERE ' + sql.where : '';
  const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM invoices' + where, sql.values);
  const [rows] = await db.query(
    'SELECT no, client, status, due, amount FROM invoices' + where +
      ' ORDER BY ' + sql.orderBy + ' LIMIT ' + sql.limit + ' OFFSET ' + sql.offset,
    sql.values);
  return respond(query, rows, n);
});
```

Column names in the SQL come only from the definition, and every value is a bound parameter.

## 2c. A PHP page that prints the table

The PHP page prints one page of the table and its pager, so it works with JavaScript off. The web table then takes it over and asks PHP for one page of JSON at a time.

```php
use Plaidgrid\Table;

$table = Table::fromJson(file_get_contents(__DIR__ . '/invoices.table.json'));
$query = $table->read($_SERVER['QUERY_STRING'] ?? '');
$sql   = $query->sql('mysql');
// ... run the COUNT and the SELECT as in the Node example, with $sql->values() ...
```

```php
<table id="invoices" <?= $query->enhanceAttributes($total, '/api/invoices') ?>>
  <thead><tr><th data-pg-col="no">Invoice</th> ... </tr></thead>
  <tbody>
    <?php foreach ($query->respond($rows, $total)['rows'] as $row): ?>
      <tr data-pg-id="<?= htmlspecialchars($row['no']) ?>"> ... </tr>
    <?php endforeach ?>
  </tbody>
</table>
<nav data-pg-for="invoices"> ... links from $query->pagination($total) ... </nav>
```

```js
import { enhance } from '@plaidgrid/dom';
enhance(document.getElementById('invoices'), { spec: invoicesJson, syncUrl: true });
```

[Servers](servers.md#a-printed-table-the-web-table-takes-over) has the whole recipe.

## Run the demo yourself

```sh
git clone https://github.com/Rafli1709/plaidgrid && cd plaidgrid
npm ci
npm run demo      # http://localhost:5173, with the Node adapter at /api/invoices
npm run demo:php  # http://localhost:5174, with the PHP adapter, /printed and /enhanced
```
