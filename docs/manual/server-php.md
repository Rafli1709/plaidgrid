---
title: Server rows with PHP
---

# 8. Server rows with PHP

In this chapter you build **500 invoices in a database, one page at a time in the browser**, with PHP and PDO. It starts with SQLite, so you need no database server; [MySQL](#mysql-or-postgresql) is a one-line change.

Already printing a table in a PHP page? Jump to [a page PHP prints](#a-page-php-prints).

**You need** PHP 8.1 or newer with `mbstring` and `pdo_sqlite`. On Windows, [XAMPP](https://www.apachefriends.org/) includes them. Check with `php --version` (XAMPP's PHP is at `C:\xampp\php\php.exe`).

## Step 1: make the project and get the adapter

Make a folder, for example `invoices-php`, open a terminal in it, and install with [Composer](https://getcomposer.org/):

```sh
composer require plaidgrid/plaidgrid
```

> **Without Composer:** copy the `packages/php` folder of [the repository](https://github.com/Rafli1709/plaidgrid) into your project as `plaidgrid`, and use `require __DIR__ . '/plaidgrid/autoload.php';` instead of `vendor/autoload.php`.

## Step 2: describe the table

Create **`invoices.table.json`**. The browser and PHP read this same file:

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

## Step 3: make a database to try with

Create **`setup.php`** and run it once with `php setup.php`:

<!-- file: setup.php -->
```php
<?php
// setup.php: makes invoices.db with 500 invented invoices. Run once: php setup.php
$pdo = new PDO('sqlite:' . __DIR__ . '/invoices.db');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->exec('DROP TABLE IF EXISTS invoices');
$pdo->exec('CREATE TABLE invoices (no TEXT PRIMARY KEY, client TEXT, status TEXT, due TEXT, amount NUMERIC)');

$insert = $pdo->prepare('INSERT INTO invoices VALUES (?, ?, ?, ?, ?)');
$clients = ['CV Maju Bersama', 'Katering Dapur Ibu', 'Studio Foto Cahaya', 'Warung Bu Sri', 'Toko Buku Pena'];
$statuses = ['draft', 'sent', 'paid', 'late'];
$pdo->beginTransaction();
for ($i = 1; $i <= 500; $i++) {
    $due = date('Y-m-d', strtotime('2026-01-01 +' . intdiv($i, 2) . ' days'));
    $insert->execute([sprintf('INV-%04d', $i), $clients[$i % 5], $statuses[$i % 4], $due, 150000 + (($i * 37) % 400) * 25000]);
}
$pdo->commit();
echo "Made invoices.db with 500 invoices.\n";
```

> This example keeps `invoices.db` beside the files to stay short. On a real site, keep database files **outside** the web folder.

## Step 4: answer the table with JSON

Create **`api.php`**:

<!-- file: api.php -->
```php
<?php
// api.php: answers the table's requests, one page of JSON at a time.
require __DIR__ . '/vendor/autoload.php';

use Plaidgrid\Table;

$table = Table::fromJson(file_get_contents(__DIR__ . '/invoices.table.json'));
$query = $table->read($_SERVER['QUERY_STRING'] ?? ''); // checks every value; bad ones are left out

// For MySQL: new PDO('mysql:host=localhost;dbname=shop;charset=utf8mb4', 'app', 'password')
$pdo = new PDO('sqlite:' . __DIR__ . '/invoices.db');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$sql = $query->sql($pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
$where = $sql->where() !== '' ? ' WHERE ' . $sql->where() : '';

$count = $pdo->prepare('SELECT COUNT(*) FROM invoices' . $where);
$count->execute($sql->values());

$rows = $pdo->prepare('SELECT no, client, status, due, amount FROM invoices' . $where
    . ' ORDER BY ' . $sql->orderBy() . ' LIMIT ' . $sql->limit() . ' OFFSET ' . $sql->offset());
$rows->execute($sql->values());

header('Content-Type: application/json');
echo json_encode($query->respond($rows->fetchAll(PDO::FETCH_ASSOC), (int) $count->fetchColumn()));
```

## Step 5: write the page

Create **`index.html`**:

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
      source: remoteRows({
        load: async (query, signal) => {
          const answer = await fetch('api.php?' + query, { signal });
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

## Step 6: run it

```sh
php -S localhost:8000
```

Open <http://localhost:8000>. Search, sort, filter and turn pages: each change asks `api.php` for one page. In XAMPP, put the folder in `C:\xampp\htdocs\` and open `http://localhost/invoices-php/`.

If something fails, press **F12**, open the **Network** tab, click the request to `api.php` and read the answer: a PHP error shows there.

## How it works

1. `Table::fromJson` checks the definition, with the same checks as the browser.
2. `read` reads the query string. A wrong value is left out and listed in `$query->problems()`.
3. `sql()` gives `where()`, `values()`, `orderBy()`, `limit()` and `offset()`. Column names come only from the definition; every value is bound as a parameter.
4. `respond` turns the database rows into the JSON the table reads.

Use the **raw** `$_SERVER['QUERY_STRING']` rather than `$_GET`: PHP keeps only the last of a repeated name. `respond` sends **every** property of a row to the browser, so name the columns in your `SELECT` and never use `SELECT *`. The `SELECT` must return columns named like the column ids (alias a different one: `SELECT customer_name AS client`, and set `dbColumn` in the definition).

## MySQL or PostgreSQL

Change the `new PDO(...)` line. `sql()` follows the driver name by itself:

```php
$pdo = new PDO('mysql:host=localhost;dbname=shop;charset=utf8mb4', 'app', getenv('DB_PASSWORD'));
// or
$pdo = new PDO('pgsql:host=localhost;dbname=shop', 'app', getenv('DB_PASSWORD'));
```

## Only the rows this person may see

**The table only shows what your SQL returns, so put your own rules in the SQL,** joined with `AND`:

```php
$conditions = ['company_id = ?'];
$values = [$signedInUser['company_id']];
if ($sql->where() !== '') {
    $conditions[] = '(' . $sql->where() . ')';
    $values = array_merge($values, $sql->values());
}
$where = ' WHERE ' . implode(' AND ', $conditions);
```

## A page PHP prints

Many PHP sites print the table themselves. plaidgrid can take such a page over: PHP prints the first page, **it works without JavaScript**, and with JavaScript the table asks `api.php` for every later page.

Create **`printed.php`** beside the files above:

<!-- file: printed.php -->
```php
<?php
// printed.php: prints one page of the table; the script then takes it over.
require __DIR__ . '/vendor/autoload.php';

use Plaidgrid\Table;

$table = Table::fromJson(file_get_contents(__DIR__ . '/invoices.table.json'));
$query = $table->read($_SERVER['QUERY_STRING'] ?? '');

$pdo = new PDO('sqlite:' . __DIR__ . '/invoices.db');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$sql = $query->sql('sqlite');
$where = $sql->where() !== '' ? ' WHERE ' . $sql->where() : '';
$count = $pdo->prepare('SELECT COUNT(*) FROM invoices' . $where);
$count->execute($sql->values());
$total = (int) $count->fetchColumn();

$pager = $query->pagination($total);
if ($pager['page'] !== $query->page()) { // past the last page: print the last page
    $query = $query->withPage($pager['page']);
    $sql = $query->sql('sqlite');
}

$select = $pdo->prepare('SELECT no, client, status, due, amount FROM invoices' . $where
    . ' ORDER BY ' . $sql->orderBy() . ' LIMIT ' . $sql->limit() . ' OFFSET ' . $sql->offset());
$select->execute($sql->values());
$rows = $query->respond($select->fetchAll(PDO::FETCH_ASSOC), $total)['rows'];

$e = fn ($text) => htmlspecialchars((string) $text, ENT_QUOTES);
$link = fn (int $page) => '?' . $query->withPage($page)->toQuery();
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Invoices</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@plaidgrid/dom@0.3/plaidgrid.css">
</head>
<body>
  <form method="get" data-pg-for="invoices">
    <label>Search <input type="search" name="q" value="<?= $e($query->search()) ?>"></label>
    <button>Search</button>
  </form>

  <table id="invoices" <?= $query->enhanceAttributes($total, 'api.php') ?>>
    <caption>Invoices</caption>
    <thead>
      <tr>
        <th data-pg-col="no">Invoice</th>
        <th data-pg-col="client">Client</th>
        <th data-pg-col="status">Status</th>
        <th data-pg-col="due">Due</th>
        <th data-pg-col="amount">Amount</th>
      </tr>
    </thead>
    <tbody>
      <?php foreach ($rows as $row): ?>
        <tr data-pg-id="<?= $e($row['no']) ?>">
          <td><?= $e($row['no']) ?></td>
          <td><?= $e($row['client']) ?></td>
          <td><?= $e($row['status']) ?></td>
          <td data-pg-value="<?= $e($row['due']) ?>"><?= $e(date('j M Y', strtotime($row['due']))) ?></td>
          <td data-pg-value="<?= $e($row['amount']) ?>">Rp <?= $e(number_format((float) $row['amount'], 0, ',', '.')) ?></td>
        </tr>
      <?php endforeach ?>
    </tbody>
  </table>

  <nav aria-label="Pages" data-pg-for="invoices">
    <?php foreach ($pager['window'] as $n): ?>
      <?php if ($n === '…'): ?> …
      <?php elseif ($n === $pager['page']): ?><strong><?= $n ?></strong>
      <?php else: ?><a href="<?= $e($link($n)) ?>"><?= $n ?></a>
      <?php endif ?>
    <?php endforeach ?>
  </nav>

  <script type="importmap">
    {
      "imports": {
        "@plaidgrid/core": "https://cdn.jsdelivr.net/npm/@plaidgrid/core@0.3/dist/index.js",
        "@plaidgrid/dom": "https://cdn.jsdelivr.net/npm/@plaidgrid/dom@0.3/dist/index.js"
      }
    }
  </script>
  <script type="module">
    import { defineTable } from '@plaidgrid/core';
    import { enhance } from '@plaidgrid/dom';

    const definition = defineTable(await (await fetch('invoices.table.json')).json());
    enhance(document.getElementById('invoices'), { spec: definition, locale: 'id-ID', syncUrl: true });
  </script>
</body>
</html>
```

Open <http://localhost:8000/printed.php>. Turn JavaScript off in the browser and reload: the table, its search form and its page links still work.

What makes it work:

| In the page | What it does |
|---|---|
| `enhanceAttributes($total, 'api.php')` | Tells the table where the JSON is and how many rows match |
| `data-pg-col`, `data-pg-id` | Name the columns and rows |
| `data-pg-value` | The raw value behind formatted text |
| `data-pg-for="invoices"` | The printed search form and pager: hidden once the table takes over |

Later pages arrive as JSON, so a link or badge you print in a cell is not repeated on them: give `enhance` a [`render`](cells.md#draw-a-cell-yourself-render) function that draws it from the value.

## Act on the selected rows

The browser sends what [`getSelection()`](from-code.md#selected-rows) gives (`fetch('mark-paid.php', { method: 'POST', body: JSON.stringify(table.getSelection()) })`). PHP finds the rows with the same rules:

<!-- file: mark-paid.php -->
```php
<?php
// mark-paid.php
require __DIR__ . '/vendor/autoload.php';

use Plaidgrid\Table;

$selection = json_decode(file_get_contents('php://input'), true) ?? [];
$table = Table::fromJson(file_get_contents(__DIR__ . '/invoices.table.json'));
$pdo = new PDO('sqlite:' . __DIR__ . '/invoices.db');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$strings = fn ($list) => array_values(array_filter((array) $list, 'is_string'));
$marks = fn (array $list) => implode(', ', array_fill(0, count($list), '?'));

if (empty($selection['allMatching'])) {
    $ids = array_slice($strings($selection['ids'] ?? []), 0, 1000);
    if ($ids) {
        $pdo->prepare("UPDATE invoices SET status = 'paid' WHERE no IN (" . $marks($ids) . ')')->execute($ids);
    }
    exit;
}

$query = $table->read((string) ($selection['query'] ?? ''));
if ($query->problems()) { // a dropped filter would match too much
    http_response_code(400);
    exit;
}
$sql = $query->sql('sqlite');
$except = $strings($selection['except'] ?? []);
$conditions = [];
if ($sql->where() !== '') $conditions[] = '(' . $sql->where() . ')';
if ($except) $conditions[] = 'no NOT IN (' . $marks($except) . ')';
$where = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
$pdo->prepare("UPDATE invoices SET status = 'paid'" . $where)->execute(array_merge($sql->values(), $except));
```

> **Before you ship:** check that the person is signed in and may change these rows (put the same `company_id` rule in the `UPDATE`), and protect the `POST` against cross-site requests (CSRF) as your framework does it.

The [server reference](../servers.md#php) lists every method.
