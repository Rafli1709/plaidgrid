# plaidgrid

A free MIT table for the web, phones and servers: one headless TypeScript core decides what to show, a ready-made web table draws it, and Node and PHP adapters answer the same query format on the server. Every feature is free, with no paid tier.

**Status: early, private, 0.x.** The spec folder, the core, the web table with its phone card view and the Node and PHP server adapters exist, with a demo page. The React wrapper comes next. Nothing is published to npm or Packagist yet.

| Package | What it holds | State |
|---|---|---|
| `@plaidgrid/core` (`packages/core`) | Table definition, state, sorting, search, filters, paging, selection, query format, CSV | Built and tested |
| `spec/` (not published) | The definition schema, the query format rules, 40 invented rows and the shared test cases | Built: 191 cases |
| `@plaidgrid/dom` (`packages/dom`) | The web table and its phone card view, upgrading a printed `<table>` (also one the server paged), CSS | Built and tested |
| `@plaidgrid/react` | A hook and components with the same markup as dom | Not started |
| `@plaidgrid/server` (`packages/server`) | Node adapter: reads the query, gives SQL pieces for MySQL, PostgreSQL and SQLite | Built; the shared cases pass on all three |
| `plaidgrid/plaidgrid` (`packages/php`) | PHP adapter for PDO, PHP 8.1+, no Composer packages at run time | Built; the shared cases pass on all three |

## Run the checks

Needs Node 22.18 or newer (the tests run TypeScript through Node's own type stripping), Python 3.10+ (for the case reference) and, for the PHP adapter, PHP 8.1+ with mbstring and pdo_sqlite.

```sh
npm ci
npm run check     # the cases match the reference, typecheck, tests, size budgets
npm run test:php  # the PHP adapter's tests and the shared cases on SQLite
npm run demo      # builds the demo and serves it on http://localhost:5173, with the Node adapter at /api/invoices
npm run demo:php  # the same demo on http://localhost:5174, with the PHP adapter at /api/invoices, /printed and /enhanced
npm run browser   # the demo in real Chromium, Firefox and WebKit, wide and at phone size, with axe checks,
                  # and the PHP /enhanced page when PHP is here
                  # (needs `npx playwright install chromium firefox webkit` once)
```

The server adapters' shared cases run on SQLite by default. To run them on MySQL 8 and PostgreSQL 16 as well, as CI does, give their addresses: `PLAIDGRID_MYSQL=mysql://user:password@127.0.0.1:3306/db` and `PLAIDGRID_POSTGRES=postgres://user:password@127.0.0.1:5432/db`. The tests make a `people` table there.

## The demo

`demo/` is an invoices page: 133 invented invoices with search, sort by up to three columns, filters, a columns menu, selection and a pager, in English or Indonesian. It can take its rows from the page, from a stand-in server that answers slowly and can fail on purpose (to show the loading and error states), or from a real server on this computer at `/api/invoices`: the Node adapter on SQLite with `npm run demo`, or the PHP adapter on SQLite with `npm run demo:php`. The PHP server also has `/printed`, a page with no JavaScript where PHP prints the table and its pager itself, and `/enhanced`, the same printed page where the web table takes over with `enhance()` while PHP keeps the paging: the printed page is shown without asking for it again, every later change asks PHP for one page of JSON, and with JavaScript off the printed page still works. `npm run demo` builds the page with no bundler (Node strips the types) and serves it on this computer only.

## How behaviour is pinned

`spec/cases/*.json` is the real definition of what plaidgrid does. Each case's answer is worked out by `spec/tools/reference.py`, a separate Python implementation, so the core and the reference have to agree. Every implementation runs the same files; see `spec/README.md`.

## License

MIT, in `LICENSE`. Each source file starts with `// SPDX-License-Identifier: MIT`.
