# Changelog

All notable changes to plaidgrid are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/): while plaidgrid is at 0.x, a minor version (0.2.0) may change the API, and a patch version (0.1.1) never does. The query and answer format is versioned on its own (format v1) and changes only with a new `v`.

## [Unreleased]

### Added

- **Kotlin and Android** (`packages/kotlin`, not on Maven Central yet): `plaidgrid-core`, the core in plain Kotlin, which passes all 191 shared cases, and `plaidgrid-compose`, the table for Jetpack Compose with Material 3: `rememberPlaidTable()` with rows in memory or from a server, and `PlaidTable` with cards on a phone, a table where there is room, search, sort, a filter form, columns, selection, pages and Show more, in English and Indonesian. An example app in `examples/android`.

### Fixed

- With several tables on one page, each table's page buttons are now named after it ("Pages: Invoices"), so screen readers can tell them apart. A `messages.pages` of your own still comes first.

## [0.2.0] - 2026-12-24

`@plaidgrid/react` is new. The other packages work as they did in 0.1.0; all of them move to 0.2.0 together.

### Added

- **`@plaidgrid/react`** for React 18 and 19: `<PlaidTable>`, the web table as a component with rows from state (`rows`) or from a server (`load`), React content in cells and cards (`render`), and every option of `mount` as a prop; `usePlaidTable()` and `useTableView()` for markup of your own. An example app in `examples/react`, a [guide](docs/react.md), and a check that packs the packages, installs them into the app and uses it in three browsers.
- `npm run pack:app -- ../my-app` writes the packages as `.tgz` files into an app's `vendor` folder, to try changes that are not released yet.

## [0.1.0] - 2026-12-24

The first version. Every package below is at 0.1.0.

### Added

- **Spec** (`spec/`): the table definition schema (format v1), the query and answer rules, 40 invented rows, and 191 shared test cases whose answers come from a separate Python implementation.
- **`@plaidgrid/core`**: `defineTable`, `createTable` with `localRows` or `remoteRows`; search, sorting by up to three columns, eight filter operators, paging with a page window and a Show more mode, selection by row id with "all matching except these", column hiding, moving and widths, state as a query string and as JSON, CSV export with a formula guard, late server answers dropped, and a starting server answer that is shown without a new request. No dependencies; runs in browsers, Node 20+, Bun, Deno and Hermes.
- **`@plaidgrid/dom`**: `mount()`, an accessible HTML table with a search box, a filter form and a columns menu built from the definition, sort buttons, row headers, selection with a mixed page check box and "select all matching", a live status line, a pager and page sizes, loading and error states, and the state in the address with Back. A phone card view below a chosen width, with bottom sheets for sort and filters and Show more. `enhance()` takes over a printed `<table>`, with every row printed or with one page printed and the server paging. English and Indonesian texts, right-to-left layouts, light and dark CSS through custom properties.
- **`@plaidgrid/server`** (Node): `readQuery`, `sqlPieces` for MySQL, PostgreSQL and SQLite, `respond`, `pagination` and `enhanceAttributes`.
- **`plaidgrid/plaidgrid`** (PHP 8.1+): the same reading and SQL pieces for PDO, with `Table::fromJson`, `read()`, `sql()`, `respond()`, `pagination()`, `withPage()` and `enhanceAttributes()`. Works with or without Composer.
- **Docs site** (`docs/`, GitHub Pages): a manual that goes step by step from a first table to Node and PHP servers, 27 live examples with their code, the reference, and the demo as a playground.
- **Checks:** unit tests, the shared cases on SQLite, MySQL 8 and PostgreSQL 16 for both adapters, size budgets, a check of the built npm packages, the demo in Chromium, Firefox and WebKit with axe-core, wide and at phone size, and the docs' own code (every example, and the manual's programs) in the same browsers.

### Known limits

- No React wrapper yet; it is planned before 1.0.
- Read-only: inline editing comes in v1.x.
- See [`docs/limits.md`](docs/limits.md) for the rest, including where MySQL, PostgreSQL and SQLite differ from the browser on capitals, accents and text order.

[Unreleased]: https://github.com/Rafli1709/plaidgrid/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Rafli1709/plaidgrid/releases/tag/v0.2.0
[0.1.0]: https://github.com/Rafli1709/plaidgrid/releases/tag/v0.1.0
