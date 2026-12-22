# plaidgrid

A free MIT table for the web, phones and servers: one headless TypeScript core decides what to show, a ready-made web table draws it, and Node and PHP adapters answer the same query format on the server. Every feature is free, with no paid tier.

**Status: early, private, 0.x.** The first three build steps exist: the spec folder, the core and the web table's wide layout, with a demo page. Nothing is published to npm or Packagist yet.

| Package | What it holds | State |
|---|---|---|
| `@plaidgrid/core` (`packages/core`) | Table definition, state, sorting, search, filters, paging, selection, query format, CSV | Built and tested |
| `spec/` (not published) | The definition schema, the query format rules, 40 invented rows and the shared test cases | Built: 191 cases |
| `@plaidgrid/dom` (`packages/dom`) | The web table, upgrading a printed `<table>`, CSS; the phone card view comes next | Table layout built and tested |
| `@plaidgrid/react` | A hook and components with the same markup as dom | Not started |
| `@plaidgrid/server` | Node adapter: reads the query, gives SQL pieces for MySQL, PostgreSQL and SQLite | Not started |
| `plaidgrid/plaidgrid` | PHP adapter for PDO | Not started |

## Run the checks

Needs Node 22.18 or newer (the tests run TypeScript through Node's own type stripping) and Python 3.10+ (for the case reference).

```sh
npm ci
npm run check     # the cases match the reference, typecheck, tests, size budgets
npm run demo      # builds the demo and serves it on http://localhost:5173
npm run browser   # the demo in real Chromium, Firefox and WebKit, with axe checks
                  # (needs `npx playwright install chromium firefox webkit` once)
```

## The demo

`demo/` is an invoices page: 133 invented invoices with search, sort by up to three columns, filters, a columns menu, selection and a pager, in English or Indonesian. It can take its rows from the page or from a stand-in server that answers slowly and can fail on purpose, to show the loading and error states. `npm run demo` builds it with no bundler (Node strips the types) and serves it on this computer only.

## How behaviour is pinned

`spec/cases/*.json` is the real definition of what plaidgrid does. Each case's answer is worked out by `spec/tools/reference.py`, a separate Python implementation, so the core and the reference have to agree. Every implementation runs the same files; see `spec/README.md`.

## License

MIT, in `LICENSE`. Each source file starts with `// SPDX-License-Identifier: MIT`.
