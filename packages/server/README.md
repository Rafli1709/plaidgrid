# @plaidgrid/server

The Node adapter of plaidgrid. It reads the query the web table sends, checks every value by the same rules as the browser, and gives back the pieces of a SQL statement for MySQL, PostgreSQL or SQLite. It never runs the statement, and it does not depend on a web framework or a database driver.

Version 0.3.1. Install with `npm install @plaidgrid/server` (it brings `@plaidgrid/core`); a [step-by-step Node server](https://rafli1709.github.io/plaidgrid/manual/server-node.html) and the [reference](https://rafli1709.github.io/plaidgrid/servers.html) are on the docs site.

```ts
import { defineTable } from '@plaidgrid/core';
import { readQuery, sqlPieces, respond } from '@plaidgrid/server';
import invoicesJson from './invoices.table.json' with { type: 'json' };

const spec = defineTable(invoicesJson); // the same file the browser and the PHP adapter read

fastify.get('/api/invoices', async (req) => {
  const query = readQuery(spec, req.raw.url.split('?')[1] ?? ''); // the raw query string is best
  const sql = sqlPieces(spec, query, { dialect: 'mysql' });       // { where, values, orderBy, limit, offset }
  const where = sql.where ? ' WHERE ' + sql.where : '';
  const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM invoices' + where, sql.values);
  const [rows] = await db.query(
    'SELECT id, client, amount, due, status FROM invoices' + where +
      ' ORDER BY ' + sql.orderBy + ' LIMIT ' + sql.limit + ' OFFSET ' + sql.offset,
    sql.values);
  return respond(query, rows, n);
});
```

On PostgreSQL the placeholders are `$1`, `$2` and so on. When your statement already has some, pass `firstPlaceholder`. `limit` and `offset` are whole numbers the adapter checked, so they can go straight into the SQL text on every dialect.

## What it gives

| Function | What it does |
|---|---|
| `readQuery(spec, input)` | Reads a query string, `URLSearchParams` or a plain object. Never throws on a visitor's input: a wrong value is left out and listed in `problems`. Also gives `state` (every value in its normal form) and `query` (the normal form as text, the same as the core's `toQuery()`). |
| `sqlPieces(spec, query, { dialect, firstPlaceholder? })` | `where` (without the word WHERE, `''` when nothing is filtered), `values`, `orderBy` (always ending with the row id), `limit`, `offset`. Dialects: `mysql`, `postgres` (or `pgsql`), `sqlite`. |
| `respond(query, rows, total)` | The answer in response format v1: `{ v, rows, total, page, perPage, ignored }`. It puts driver values in the form the core reads: decimals as text, dates as YYYY-MM-DD (a driver's `Date` is read on this computer's clock, the way drivers make it), yes/no as `true` and `false`, and whole numbers past 2^53 as text. Keys that are not column ids are left as they are. |
| `pagination(query, total)` | `{ page, pages, perPage, total, from, to, window }` for a pager the server prints itself. A page past the end becomes the last page. |
| `readEdit(spec, body)` | Reads a saved change `{ id, changes }`, the body the web table's `save` sends. Never throws on a visitor's input: a wrong value is listed in `problems` and left out. |
| `updateSql(spec, edit, { dialect, firstPlaceholder?, table? })` | `set`, `where` and `values` for an `UPDATE` of one row, or `null` when nothing valid changes. **Check who may change that row and those columns before running it.** |
| `enhanceAttributes(query, total, src)` | `data-pg-src`, `data-pg-total` and `data-pg-query` for the `<table>` tag of a table the page prints, escaped for HTML, so the web table's `enhance()` can take it over while this server keeps the paging. The query is the printed page's, moved to the last page past the end. |

`respond()` sends **every** property of a row to the browser, also those that are not columns of the table. Name the columns in your `SELECT` and never use `SELECT *`, so that nothing private goes along.

The rows should be keyed by column id, so alias a column whose `dbColumn` differs: `SELECT c.name AS client`.

## The SQL it writes

- Column names come only from the checked definition and are quoted for the dialect (`` `c`.`name` `` or `"c"."name"`). Nothing a visitor types goes into the SQL text.
- Every value is a parameter. Whole numbers and decimals get a cast where the database would otherwise compare text with a number as two floats: `CAST(? AS SIGNED)` and `CAST(? AS DECIMAL(24,6))` on MySQL, `CAST($1 AS BIGINT)` and `CAST($1 AS NUMERIC)` on PostgreSQL (so an 18-digit number on an INTEGER column matches nothing instead of failing), `CAST(? AS INTEGER)` and `CAST(? AS NUMERIC)` on SQLite. Yes/no is bound as 1 and 0, or `true` and `false` on PostgreSQL.
- `contains`, `starts` and the search use `LIKE` (`ILIKE` on PostgreSQL) with `%`, `_` and `!` made plain and `ESCAPE '!'`. The search looks in every searchable column with OR.
- Empty values sort last in both directions: `(col IS NULL), col` on MySQL and SQLite, `NULLS LAST` on PostgreSQL. For text, an empty string counts as empty too: `(col IS NULL OR col = '')`, as in the browser.
- A column with `"sortBy": "allowed"` is ordered by a `CASE` with the texts of its `allowed` list, which come from your definition and never from a visitor.

## Where the database decides

The browser compares text by its own rules (natural order, ignoring capitals and accents). On a server the column's collation decides, so a few shared cases are skipped per dialect in `cases.skip.json`, each with its reason:

- **MySQL 8** with `utf8mb4_0900_ai_ci`: every case passes. That collation also ignores capitals in `eq` and `in` filters on text, where the browser does not.
- **PostgreSQL 16**: `ILIKE` ignores capitals but not accents, and the `und-x-icu` order sets `andre` before `André` where plaidgrid ties them. 5 cases skipped.
- **SQLite**: `LIKE` ignores only ASCII capitals and the default `BINARY` order is by bytes. 5 cases skipped. SQLite also keeps decimals as 8-byte floats, so store money as whole units or text if every digit matters; declare decimal columns `NUMERIC` so comparisons are numeric.

The cases tagged `memory-only` (selection, CSV, natural order) happen in the browser and are not run here.

## Tests

`npm test` runs the adapter's own tests and every shared case on SQLite (`node:sqlite`). Each case runs twice: as a server answers an address straight away, and through the core's `remoteRows`, the way the web table uses it. Set `PLAIDGRID_MYSQL=mysql://user:password@host:3306/db` and `PLAIDGRID_POSTGRES=postgres://user:password@host:5432/db` to run them on MySQL and PostgreSQL too; CI does, with `PLAIDGRID_REQUIRE_DBS=1`. The test database gets a `people` table with the 40 invented rows; nothing else in it is touched.
