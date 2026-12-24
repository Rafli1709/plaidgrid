---
title: Servers
---

# Servers

Both adapters read the query the web table sends, check every value by the same rules as the browser, and give back the pieces of one SQL statement for MySQL, PostgreSQL or SQLite. They never run the statement themselves, so they fit any framework, driver or query builder.

- Column names come only from the definition and are quoted for the database. Nothing a visitor types goes into the SQL text.
- Every value is a bound parameter, with casts so numbers compare exactly (an 18-digit decimal is not rounded through a float).
- `contains`, `starts` and the search use `LIKE` (`ILIKE` on PostgreSQL) with `%`, `_` and `!` made plain.
- Empty values sort last in both directions, and the row id ends every sort, so paging never shows a row twice.

## Node

`npm install @plaidgrid/server`. No dependency on a web framework or a database driver.

```ts
import { defineTable } from '@plaidgrid/core';
import { readQuery, sqlPieces, respond } from '@plaidgrid/server';

const spec = defineTable(invoicesJson); // the same file the browser reads

app.get('/api/invoices', async (req, res) => {
  const query = readQuery(spec, req.url.split('?')[1] ?? ''); // the raw query string keeps repeated names
  const sql = sqlPieces(spec, query, { dialect: 'postgres' }); // 'mysql', 'postgres' or 'sqlite'
  const where = sql.where ? ' WHERE ' + sql.where : '';
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM invoices' + where, sql.values);
  const { rows } = await pool.query(
    'SELECT no, client, status, due, amount FROM invoices' + where +
      ' ORDER BY ' + sql.orderBy + ' LIMIT ' + sql.limit + ' OFFSET ' + sql.offset,
    sql.values);
  res.json(respond(query, rows, n));
});
```

| Function | Gives |
|---|---|
| `readQuery(spec, input)` | The checked query, its `problems` and its normal form |
| `sqlPieces(spec, query, { dialect, firstPlaceholder? })` | `where`, `values`, `orderBy`, `limit`, `offset`. PostgreSQL uses `$1`, `$2`; `firstPlaceholder` starts later when your statement has its own |
| `respond(query, rows, total)` | The JSON answer, with driver values put in the form the core reads |
| `pagination(query, total)` | Page, pages, from, to and the page window, for a pager the server prints |
| `enhanceAttributes(query, total, src)` | The `data-pg-*` attributes for a printed `<table>` |
| `readEdit(spec, body)`, `updateSql(spec, edit, { dialect })` | A checked change and the pieces of its `UPDATE` ([Saving edits](#saving-edits), since 0.3) |

Reference: the [`@plaidgrid/server` README](https://github.com/Rafli1709/plaidgrid/blob/main/packages/server/README.md).

## PHP

`composer require plaidgrid/plaidgrid`, or copy `packages/php` and `require 'plaidgrid/autoload.php'`. PHP 8.1+ with mbstring; no Composer packages at run time.

```php
use Plaidgrid\Table;

$table = Table::fromJson(file_get_contents(__DIR__ . '/invoices.table.json'));
$query = $table->read($_SERVER['QUERY_STRING'] ?? ''); // $_GET works, but loses repeated names
$sql   = $query->sql($pdo->getAttribute(PDO::ATTR_DRIVER_NAME));

$where = $sql->where() !== '' ? ' WHERE ' . $sql->where() : '';
$count = $pdo->prepare('SELECT COUNT(*) FROM invoices' . $where);
$count->execute($sql->values());
$rows = $pdo->prepare('SELECT no, client, status, due, amount FROM invoices' . $where
    . ' ORDER BY ' . $sql->orderBy() . ' LIMIT ' . $sql->limit() . ' OFFSET ' . $sql->offset());
$rows->execute($sql->values());

header('Content-Type: application/json');
echo json_encode($query->respond($rows->fetchAll(PDO::FETCH_ASSOC), (int) $count->fetchColumn()));
```

Every placeholder is `?`, on PostgreSQL too, because PDO numbers them itself. The methods match the Node adapter: `problems()`, `toQuery()`, `sql()`, `respond()`, `pagination()`, `withPage()` and `enhanceAttributes()`.

Reference: the [`plaidgrid/plaidgrid` README](https://github.com/Rafli1709/plaidgrid/blob/main/packages/php/README.md).

## Saving edits

Since 0.3 both adapters also check a change the [web table](web-table.md#editing) sends, `{ id, changes: { column: value } }`, by the browser's rules, and give the pieces of its `UPDATE`. Only `editable` columns are taken; a wrong value is reported in `problems`, never thrown.

```ts
import { readEdit, updateSql } from '@plaidgrid/server';

app.patch('/api/invoices/:id', async (req, res) => {
  const edit = readEdit(spec, req.body); // express.json()
  if (!edit.ok) return res.status(422).json({ problems: edit.problems });
  const sql = updateSql(spec, edit, { dialect: 'postgres' });
  // your own condition for who may change the row
  await pool.query('UPDATE invoices SET ' + sql.set + ' WHERE ' + sql.where + ' AND owner_id = $' + (sql.values.length + 1),
    [...sql.values, req.user.id]);
  res.sendStatus(204);
});
```

```php
$edit = $table->readEdit(file_get_contents('php://input'));
if (!$edit->ok()) {
    http_response_code(422);
    exit(json_encode(['problems' => $edit->problems()]));
}
$sql = $edit->sql($pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
$st = $pdo->prepare('UPDATE invoices SET ' . $sql->set() . ' WHERE ' . $sql->where() . ' AND owner_id = ?');
$st->execute([...$sql->values(), $userId]);
```

The adapters check **what** a new value may be, not **who** may make it. Your endpoint must still:

- check that the visitor is signed in and may change this row and these columns (`changes`); the web table's `canEdit` only chooses what the screen offers;
- refuse cross-site forged requests, as for any change (a CSRF token, or a same-site cookie and a content type check).

A column with `dbColumn` written as `table.column` needs `table` in the options (PHP: the second argument of `sql()`), and only columns of the updated table can be saved.

## A printed table the web table takes over

A page can print one page of the table, so it works with JavaScript off, and let the web table take it over while the server keeps the paging:

1. Read the query and run the statement as above.
2. Print `enhanceAttributes($total, '/api/invoices')` in the `<table>` tag, `data-pg-col` on each header cell and `data-pg-id` on each row. Print every column the web table can show, using `respond()`'s values or a `data-pg-value` beside formatted text.
3. Print a pager from `pagination($total)` and your search form, each with `data-pg-for="<the table's id>"`.
4. Answer JSON at the address you gave, from the same query code.
5. In the page's script: `enhance(document.getElementById('invoices'), { spec: invoicesJson, syncUrl: true })`. Give `render` for any cell that shows a link or badge, since later pages come as JSON.

The demo's `/enhanced` page (`npm run demo:php`) does all of this; its code is in [`demo/php/router.php`](https://github.com/Rafli1709/plaidgrid/blob/main/demo/php/router.php).

## Databases

Both adapters run every shared test case on MySQL 8, PostgreSQL 16 and SQLite in CI. Text order and accents follow the column's collation, so a few cases are skipped per database, each with its reason; see [Known limits](limits.md#databases).
