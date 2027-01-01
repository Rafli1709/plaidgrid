---
title: Server rows with Node
---

# 7. Server rows with Node

In this chapter you build a small working server: **500 invoices in a database, one page at a time in the browser.** Search, sorting, filters and pages all happen in the database.

It uses SQLite, which is built into Node, so you need no database server. Swapping in [MySQL or PostgreSQL](#mysql-or-postgresql) afterwards is a few lines.

**You need** [Node.js](https://nodejs.org/) 22.13 or newer. Check with `node --version`.

## Step 1: make the project

In a terminal:

```sh
mkdir invoices-server
cd invoices-server
npm init -y
npm pkg set type=module
npm install @plaidgrid/server
```

`@plaidgrid/server` brings `@plaidgrid/core` with it.

## Step 2: describe the table

Create **`invoices.table.json`**. The browser and the server read this same file:

<!-- file: invoices.table.json -->
```json
{
  "v": 1,
  "rowId": "no",
  "columns": [
    { "id": "no", "title": "Invoice", "kind": "text", "sortable": true, "searchable": true, "priority": 1 },
    { "id": "client", "title": "Client", "kind": "text", "sortable": true, "searchable": true },
    { "id": "status", "title": "Status", "kind": "text", "allowed": ["draft", "sent", "paid", "late"], "sortable": true },
    { "id": "due", "title": "Due", "kind": "date", "sortable": true },
    { "id": "amount", "title": "Amount", "kind": "decimal", "sortable": true, "format": "idr" }
  ],
  "filters": [
    { "name": "status", "column": "status", "op": "in" },
    { "name": "due_from", "column": "due", "op": "gte" },
    { "name": "min_amount", "column": "amount", "op": "gte" }
  ],
  "sort": { "default": "-due" },
  "paging": { "size": 10, "maxSize": 100 }
}
```

## Step 3: write the server

Create **`server.mjs`**:

<!-- file: server.mjs -->
```js
// server.mjs: http://localhost:3000
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { defineTable } from '@plaidgrid/core';
import { readQuery, sqlPieces, respond } from '@plaidgrid/server';

const definition = defineTable(JSON.parse(readFileSync(new URL('./invoices.table.json', import.meta.url), 'utf8')));

// A database in memory, filled with 500 invented invoices. Use your own database here.
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE invoices (no TEXT PRIMARY KEY, client TEXT, status TEXT, due TEXT, amount NUMERIC)');
const insert = db.prepare('INSERT INTO invoices VALUES (?, ?, ?, ?, ?)');
const clients = ['CV Maju Bersama', 'Katering Dapur Ibu', 'Studio Foto Cahaya', 'Warung Bu Sri', 'Toko Buku Pena'];
const statuses = ['draft', 'sent', 'paid', 'late'];
for (let i = 1; i <= 500; i++) {
  const due = new Date(Date.UTC(2026, 0, 1 + Math.floor(i / 2))).toISOString().slice(0, 10);
  insert.run('INV-' + String(i).padStart(4, '0'), clients[i % 5], statuses[i % 4], due, 150000 + ((i * 37) % 400) * 25000);
}

// One page of invoices for the query the table sent.
function invoicesPage(queryString) {
  const query = readQuery(definition, queryString); // checks every value; bad ones are left out
  const sql = sqlPieces(definition, query, { dialect: 'sqlite' }); // where, values, orderBy, limit, offset
  const where = sql.where ? ' WHERE ' + sql.where : '';
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM invoices' + where).get(...sql.values);
  const rows = db
    .prepare('SELECT no, client, status, due, amount FROM invoices' + where +
      ' ORDER BY ' + sql.orderBy + ' LIMIT ' + sql.limit + ' OFFSET ' + sql.offset)
    .all(...sql.values);
  return respond(query, rows, total); // the JSON the table understands
}

const files = { '/': ['index.html', 'text/html'], '/invoices.table.json': ['invoices.table.json', 'application/json'] };

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/invoices') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(invoicesPage(url.search.slice(1))));
    } else if (files[url.pathname]) {
      const [file, type] = files[url.pathname];
      res.writeHead(200, { 'content-type': type + '; charset=utf-8' });
      res.end(readFileSync(new URL(file, import.meta.url)));
    } else {
      res.writeHead(404).end('Not found');
    }
  } catch (error) {
    console.error(error);
    res.writeHead(500).end('Something went wrong');
  }
}).listen(3000, '127.0.0.1', () => console.log('Open http://localhost:3000'));
```

## Step 4: write the page

Create **`index.html`** next to it:

<!-- file: index.html -->
```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Invoices</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@plaidgrid/dom@0.3/plaidgrid.css">
  <script type="importmap">
    {
      "imports": {
        "@plaidgrid/core": "https://cdn.jsdelivr.net/npm/@plaidgrid/core@0.3/dist/index.js",
        "@plaidgrid/dom": "https://cdn.jsdelivr.net/npm/@plaidgrid/dom@0.3/dist/index.js"
      }
    }
  </script>
</head>
<body>
  <div id="invoices"></div>

  <script type="module">
    import { createTable, defineTable, remoteRows } from '@plaidgrid/core';
    import { mount } from '@plaidgrid/dom';

    const definition = defineTable(await (await fetch('invoices.table.json')).json());

    const table = createTable({
      spec: definition,
      locale: 'id-ID',
      // the table calls this for every change of search, sort, filters or page
      source: remoteRows({
        load: async (query, signal) => {
          const answer = await fetch('/api/invoices?' + query, { signal });
          if (!answer.ok) throw new Error('The server answered ' + answer.status);
          return answer.json();
        },
      }),
    });

    mount(document.getElementById('invoices'), table, { caption: 'Invoices', syncUrl: true });
  </script>
</body>
</html>
```

## Step 5: run it

```sh
node server.mjs
```

Open <http://localhost:3000>. You see 10 of 500 invoices. Search for `warung`, sort by amount, filter by status, turn pages. Press **F12**, choose the **Network** tab, and click a header: you see the request, such as `/api/invoices?sort=amount`.

(Node may warn that SQLite is experimental. That is fine.) Stop the server with <kbd>Ctrl</kbd>+<kbd>C</kbd>.

## How it works

1. The table turns the visitor's choices into a query string and passes it to `load`.
2. `readQuery` reads it against the definition. Anything not allowed is dropped and reported; nothing is ever trusted.
3. `sqlPieces` gives the SQL pieces. Column names come only from your definition; every value is a `?` parameter. Nothing a visitor types goes into the SQL text.
4. You run two statements: a `COUNT` for the total, and the page itself.
5. `respond` puts the result into the JSON shape the table reads.

`respond()` sends **every** property of a row to the browser, also those that are not columns of the table. Name the columns in your `SELECT` and never use `SELECT *`, so that nothing private goes along.

The `SELECT` must return columns **named like the column ids**. If your database column differs, set `dbColumn` in the definition and alias it: `SELECT customer_name AS client`.

## MySQL or PostgreSQL

Only the database lines change. **MySQL**, with `npm install mysql2`:

```js
import mysql from 'mysql2/promise';
const db = mysql.createPool({ host: 'localhost', user: 'app', password: process.env.DB_PASSWORD, database: 'shop' });

const sql = sqlPieces(definition, query, { dialect: 'mysql' });
const where = sql.where ? ' WHERE ' + sql.where : '';
const [[{ total }]] = await db.query('SELECT COUNT(*) AS total FROM invoices' + where, sql.values);
const [rows] = await db.query(
  'SELECT no, client, status, due, amount FROM invoices' + where +
    ' ORDER BY ' + sql.orderBy + ' LIMIT ' + sql.limit + ' OFFSET ' + sql.offset,
  sql.values);
return respond(query, rows, total);
```

**PostgreSQL**, with `npm install pg`:

```js
import pg from 'pg';
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const sql = sqlPieces(definition, query, { dialect: 'postgres' }); // placeholders are $1, $2, ...
const where = sql.where ? ' WHERE ' + sql.where : '';
const { rows: [{ total }] } = await db.query('SELECT COUNT(*) AS total FROM invoices' + where, sql.values);
const { rows } = await db.query(
  'SELECT no, client, status, due, amount FROM invoices' + where +
    ' ORDER BY ' + sql.orderBy + ' LIMIT ' + sql.limit + ' OFFSET ' + sql.offset,
  sql.values);
return respond(query, rows, total);
```

The function then needs to be `async`, and the request handler has to `await` it.

## With Express

```js
app.get('/api/invoices', async (req, res) => {
  const queryString = req.originalUrl.split('?')[1] ?? ''; // the raw text keeps repeated names
  res.json(await invoicesPage(queryString));
});
```

## Only the rows this person may see

**The table only shows what your SQL returns, so put your own rules in the SQL.** Join them to the table's conditions with `AND`:

```js
const conditions = ['company_id = ?'];
const values = [signedInUser.companyId];
if (sql.where) {
  conditions.push('(' + sql.where + ')');
  values.push(...sql.values);
}
const where = ' WHERE ' + conditions.join(' AND ');
```

On PostgreSQL, write your placeholder as `$1` and ask for the table's to start after it: `sqlPieces(definition, query, { dialect: 'postgres', firstPlaceholder: 2 })`.

## Act on the selected rows

The browser sends what [`getSelection()`](from-code.md#selected-rows) gives:

```js
await fetch('/api/invoices/mark-paid', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(table.getSelection()),
});
table.clearSelection();
table.refresh();
```

The server finds the rows with the same rules:

<!-- file: mark-paid.js -->
```js
function markPaid(selection) {
  if (!selection.allMatching) {
    const ids = selection.ids.filter((id) => typeof id === 'string').slice(0, 1000);
    if (ids.length === 0) return;
    const marks = ids.map(() => '?').join(', ');
    db.prepare("UPDATE invoices SET status = 'paid' WHERE no IN (" + marks + ')').run(...ids);
    return;
  }
  const query = readQuery(definition, selection.query);
  if (query.problems.length > 0) throw new Error('Bad selection'); // a dropped filter would match too much
  const sql = sqlPieces(definition, query, { dialect: 'sqlite' });
  const except = selection.except.filter((id) => typeof id === 'string');
  const conditions = [];
  if (sql.where) conditions.push('(' + sql.where + ')');
  if (except.length) conditions.push('no NOT IN (' + except.map(() => '?').join(', ') + ')');
  const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
  db.prepare("UPDATE invoices SET status = 'paid'" + where).run(...sql.values, ...except);
}
```

> **Before you ship:** check that the person is signed in and may change these rows (put the same `company_id` rule in the `UPDATE`), and protect the `POST` against cross-site requests (CSRF) as your framework does it.

The [server reference](../servers.md) lists every function.
