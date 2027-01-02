# plaidgrid

A free MIT table for the web, phones and servers. One headless TypeScript core decides what a table shows, a ready-made web table draws it as real HTML, and Node and PHP adapters answer the same query on the server. Every feature is free, with no paid tier.

- **One definition for every side.** A table is plain JSON that the browser, Node and PHP all read, so a filter means the same thing everywhere.
- **A real, accessible HTML table** with search, sorting by up to three columns, filters, a columns menu, selection (also "all 133 matching"), a pager and page sizes, in English or Indonesian, with no framework.
- **Change values in place**, checked by each column's kind and stored by your own function; **pinned columns**, columns moved by dragging, and **Excel** and CSV export.
- **Phones built in:** below a width you choose, rows become cards with bottom sheets for sort and filters.
- **Works with pages your server prints:** `enhance()` takes over a printed `<table>`, also one the server paged, and the printed page still works with JavaScript off.
- **Safe by default:** cell text is always text, server values are checked and bound as parameters, CSV cells are guarded against formulas.
- **In React, Vue, Svelte and Angular**, or as a `<plaid-grid>` tag.
- **Pinned by shared test cases** that the core and both server adapters must pass.

**[Manual](https://rafli1709.github.io/plaidgrid/manual/)** · **[Live examples](https://rafli1709.github.io/plaidgrid/examples/)** · **[Reference](https://rafli1709.github.io/plaidgrid/definition.html)** · **[Playground](https://rafli1709.github.io/plaidgrid/playground/)** · [Changelog](CHANGELOG.md) · Status: 0.3.1, with packages for [React](docs/react.md) and for [Vue, Svelte and Angular](docs/frameworks.md).

## Packages

| Package | What it holds |
|---|---|
| [`@plaidgrid/core`](packages/core) | The headless core: definition, state, sorting, search, filters, paging, selection, editing, query format, CSV and Excel. No dependencies |
| [`@plaidgrid/dom`](packages/dom) | The web table and its phone card view, upgrading a printed `<table>`, and its CSS |
| [`@plaidgrid/react`](packages/react) | The table as a React component, and the core as a hook |
| [`@plaidgrid/vue`](packages/vue) · [`@plaidgrid/svelte`](packages/svelte) · [`@plaidgrid/angular`](packages/angular) | The table as a Vue, Svelte or Angular component (from 0.3.0) |
| [Kotlin and Android](packages/kotlin) (new, on Maven Central as 0.2.0) | The core in plain Kotlin, and the table for Jetpack Compose: cards on a phone, a table on a tablet |
| [`@plaidgrid/server`](packages/server) | The Node adapter: reads the query and saved changes, and gives SQL pieces for MySQL, PostgreSQL and SQLite |
| [`plaidgrid/plaidgrid`](packages/php) | The PHP adapter for PDO, PHP 8.1+, no Composer packages at run time |
| [`spec/`](spec) (not published) | The definition schema, the query rules, 40 invented rows and the shared test cases |

## Install

```sh
npm install @plaidgrid/dom             # the web table, with the core
npm install @plaidgrid/react           # in a React app
npm install @plaidgrid/server          # on a Node server
composer require plaidgrid/plaidgrid   # on a PHP server
```

## Quick start

```json
{
  "v": 1,
  "rowId": "no",
  "columns": [
    { "id": "no", "title": "Invoice", "kind": "text", "sortable": true, "searchable": true, "priority": 1 },
    { "id": "client", "title": "Client", "kind": "text", "sortable": true, "searchable": true },
    { "id": "status", "title": "Status", "kind": "text", "allowed": ["draft", "sent", "paid", "late"], "sortable": true },
    { "id": "amount", "title": "Amount", "kind": "decimal", "sortable": true, "align": "end", "format": "idr" }
  ],
  "filters": [{ "name": "status", "column": "status", "op": "in" }],
  "sort": { "default": "no" }
}
```

**In the browser,** with the rows in the page or from a server:

```ts
import { createTable, defineTable, localRows, remoteRows } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import '@plaidgrid/dom/plaidgrid.css';

const table = createTable({
  spec: defineTable(invoicesJson),
  source: localRows(invoices), // or remoteRows({ load: (query, signal) => fetch('/api/invoices?' + query, { signal }).then((r) => r.json()) })
});
mount(document.getElementById('invoices')!, table, { caption: 'Invoices', syncUrl: true });
```

**On a Node server:**

```ts
import { readQuery, sqlPieces, respond } from '@plaidgrid/server';

const query = readQuery(spec, rawQueryString);
const sql = sqlPieces(spec, query, { dialect: 'mysql' }); // where, values, orderBy, limit, offset
// SELECT ... WHERE sql.where ORDER BY sql.orderBy LIMIT sql.limit OFFSET sql.offset, with sql.values bound
return respond(query, rows, total);
```

**On a PHP server:**

```php
$query = Plaidgrid\Table::fromJson($json)->read($_SERVER['QUERY_STRING'] ?? '');
$sql   = $query->sql('mysql');
// ... run it with PDO and $sql->values() ...
echo json_encode($query->respond($rows, $total));
```

A PHP page can also print the table itself and let the web table take it over: see [Servers](docs/servers.md#a-printed-table-the-web-table-takes-over). The [manual](https://rafli1709.github.io/plaidgrid/manual/) goes through every setup step by step, and the [examples](https://rafli1709.github.io/plaidgrid/examples/) show each feature running.

## Work on plaidgrid

Needs Node 22.18 or newer (the repo runs its TypeScript through Node's own type stripping), Python 3.10+ for the case reference and, for the PHP adapter, PHP 8.1+ with mbstring and pdo_sqlite.

```sh
npm ci
npm run check     # cases match the reference, typecheck, tests, size budgets, and the built packages
npm run test:php  # the PHP adapter's tests and the shared cases on SQLite
npm run demo      # the invoices demo on http://localhost:5173, with the Node adapter at /api/invoices
npm run examples  # the examples gallery on http://localhost:5175
npm run check:docs  # every example and the manual's programs, in a browser
npm run demo:php  # the same demo on http://localhost:5174 with the PHP adapter, /printed and /enhanced
npm run browser   # the demo in Chromium, Firefox and WebKit, wide and phone size, with axe checks
                  # (needs `npx playwright install chromium firefox webkit` once)
npm run check:react  # the React package, packed and installed into examples/react, in the same browsers
npm run check:frameworks  # the same for Vue, Svelte and Angular
npm run build     # the npm packages' dist folders
npm run pack:app -- ../my-app  # the packages as .tgz files in an app's vendor folder
```

The adapters' shared cases run on SQLite by default; set `PLAIDGRID_MYSQL=mysql://user:password@127.0.0.1:3306/db` and `PLAIDGRID_POSTGRES=postgres://user:password@127.0.0.1:5432/db` to run them on MySQL 8 and PostgreSQL 16 too, as CI does.

`spec/cases/*.json` is the real definition of what plaidgrid does. Each answer is worked out by `spec/tools/reference.py`, a separate Python implementation, so the core and the reference have to agree; see [`spec/README.md`](spec/README.md). Contributions are welcome: see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Contact

For a question or an idea, open an [issue](https://github.com/Rafli1709/plaidgrid/issues) or write to [roughlylabs@gmail.com](mailto:roughlylabs@gmail.com). Report a security problem privately, as [SECURITY.md](SECURITY.md) says.

## License

MIT, in [`LICENSE`](LICENSE). Each source file starts with `// SPDX-License-Identifier: MIT`.
