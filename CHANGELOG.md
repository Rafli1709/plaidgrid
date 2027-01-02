# Changelog

All notable changes to plaidgrid are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/): while plaidgrid is at 0.x, a minor version (0.2.0) may change the API, and a patch version (0.1.1) never does. The query and answer format is versioned on its own (format v1) and changes only with a new `v`.

## [Unreleased]

## [Kotlin 0.2.0] - 2027-01-02

### Added

- **Sorting in an order of your own on Android:** the Kotlin core reads `"sortBy": "allowed"` and sorts that column in the order of its `allowed` list, as the web table and both adapters do from 0.4.0. In Kotlin it is `Column.sortBy`. `plaidgrid-compose` comes with it and is otherwise the same as 0.1.0.

## [0.4.0] - 2027-01-02

For every npm package and the PHP package. Before you update, read "Changed": two of the changes can touch your own code.

### Added

- **Sorting in an order of your own:** `"sortBy": "allowed"` on a text column sorts it in the order of its `allowed` list, such as low, medium, high, and not by the letters. It works the same in the browser, in the Node and PHP adapters on all three databases, and in the Kotlin core from 0.2.0. Versions before this one refuse a definition that uses it, so update the server and every app that reads the same definition together.
- **Settings for the filter form**, in the web table and every framework package: `filters` also takes `{ live, keepOpen, layout, selectAll }`. `live` filters at each change, without an Apply button; `keepOpen` leaves the form open after Apply; `layout: 'horizontal'` puts each filter on a line with its choices beside each other; `selectAll` adds a "Select all" above each list of check boxes. `<plaid-grid>` has `filter-live`, `filter-keep-open`, `filter-layout` and `filter-select-all`.

### Changed

- **Apply closes the filter form**, unless a value could not be used. A click elsewhere or Escape closes the Filters and Columns menus.
- **Columns are dragged by a six-dot handle in the Columns menu**, with a mouse, a pen or a finger, as in the Android table, and not moved with arrow buttons. The arrow keys work on the handle too. Of the words, `move(title, place, of)` takes the place of `moveUp` and `moveDown`.
- **Both menus are as wide as what is in them**, and a column name of two words stays on one line.
- **A cell of your own gets the word from `valueLabels` as `cell.text`**; until now it was the stored value. If your `render` compares `cell.text` with a stored value of such a column, compare `cell.value`.

### Fixed

- With `syncUrl`, going to another page right after typing a search is a step of its own for Back; it replaced the search.
- On a table without a search box, the Filters and Columns menus no longer open partly outside the page: their buttons are at the end of the toolbar there too.

### Security

- **A stored number with very many zeros no longer slows the table down.** A row whose number column held a text such as `1.000…01` with 100,000 zeros took seconds to read. A visitor's filter or edit could not do this: those refuse so long a number at once.

## [0.3.1] - 2027-01-02

Security fixes, for every npm package and the PHP package. Nothing else changes, so updating needs no change in your code.

### Security

- **A NUL character (`%00`) in a search or a text filter is now a `bad_value`**, in the core, both adapters and the Kotlin core. Until now it was bound as it was, and PostgreSQL answers such a value with an error, so a visitor could make the page fail.
- **CSV: a formula in a number, date or yes/no column is guarded too** (`=1+1` becomes `'=1+1`). Only text columns were, so a value that was not of its column's kind could run in a spreadsheet. Real numbers, negative ones too, are left as they are.
- **The link to the plain page stays on your site** when the page's own path starts with `//`; it was read as another site's name.
- The docs now say that `respond()` sends every property of a row, and when to give an Excel file instead of a CSV.

## [Kotlin 0.1.0] - 2027-01-02

### Added

- **The Android packages are on Maven Central:** `io.github.rafli1709.plaidgrid:plaidgrid-core:0.1.0` and `plaidgrid-compose:0.1.0`, with a version of their own.
- **Pinned columns on Android.** In the Compose table a column with `"pin": "start"` or `"end"` stays in place while the table scrolls sideways, with a thin line beside it while something is out of sight behind it. The Columns sheet has a pin for each column, and a pinned one is dragged among the pinned ones. In the Kotlin core: `Table.setColumnPinned`, `Table.columnPin` and `Header.pin`, and the pins are part of `save()`, in the same JSON as on the web. An older saved state leaves the pins as they are.
- **Excel export in the Kotlin core:** `Table.exportXlsx(rows, formatted, sheet)` gives the columns shown as an `.xlsx` file, with real numbers, dates and yes/no values and no library. A check compares its cells with those of the web core. The Android example app saves one with Android's own window.
- **Editing in the Compose table** (`plaidgrid-compose`): a pencil in each cell that can be edited, and on a phone card one that opens a sheet with its fields. Lists for allowed values and yes or no, a date with a calendar, and numbers typed the way the locale writes them, in English and Indonesian. `rememberPlaidTable` takes `save` and `write`, and `PlaidTable` takes `editing`, `canEdit` and `onEdit`. What was typed survives turning the phone. The Android example app shows it.
- **Editing in the Kotlin core** (`plaidgrid-core`): `Table.edit(id, changes)` checks new values, calls your `save` and shows the change, as the web core does. Rows that are not maps need `write`, which gives a copy of a row with the new values. `readEdit` and `checkEdit` check a change on their own, `Header.editable` says which columns a table can save, and `Table.locale` and `rawText` are public now. The core now passes all 226 shared cases, the 35 for editing among them.

### Changed

- Kotlin core: `CsvRows` is called `ExportRows`, since `exportCsv` and `exportXlsx` both use it. Pinned columns come first and last in the view and in the CSV file, as on the web; until now a definition's pins changed nothing there.
- Compose table: a column is moved by dragging its six-dot handle in the Columns sheet, to any place in one go, instead of pressing arrows many times. A screen reader and the arrow keys still move it step by step.
- Kotlin core: with rows in memory, only a search, a filter, a sort, `setRows` or `refresh` puts the rows in order again, as in the web core. Going to another page keeps the order, so an edited row does not jump away.

### Security

- The fixes of 0.3.1 for a NUL character and for formulas in a CSV file are in the Kotlin core too.

## [0.3.0] - 2026-12-25

`@plaidgrid/vue`, `@plaidgrid/svelte` and `@plaidgrid/angular` are new; every package moves to 0.3.0 together.

### Added

- **Editing in the table.** Columns marked `editable` (and `required`) in the definition get a pencil in each cell, a sheet of fields on a phone card, checks by the column's kind, and your own `save` function (core option; also `enhance`), with `canEdit` and `onEdit`. `table.edit(id, changes)` does it from code. The Node and PHP adapters check a change with `readEdit` and write the `UPDATE` pieces; the shared cases grew to cover it.
- **Excel export:** `exportXlsx(table, { rows: 'page' | 'matching', formatted?, sheet? })` from `@plaidgrid/core/xlsx`, with real numbers, dates and yes/no values and no library. `table.exportData()` gives the same rows for your own format.
- **Pinned columns:** `pin: 'start' | 'end'` in the definition, a pin button in the Columns menu, and `table.setColumnPinned()`.
- **Drag to move columns** with a mouse or a pen (`dragColumns`); the Columns menu still does it by keyboard and touch.
- **Endless scrolling** for the card view (`endless: true`).
- **A `<plaid-grid>` element** (`@plaidgrid/dom/element`), with its definition and rows as JSON inside it, and events.
- **`@plaidgrid/vue`** (Vue 3.4+), **`@plaidgrid/svelte`** (Svelte 5.29+) and **`@plaidgrid/angular`** (Angular 21+): the web table as a component, with your own cell content the framework's way, and a check that packs them, installs them into an example app and uses it in three browsers.
- `@plaidgrid/react`: the `save`, `editing`, `canEdit`, `onEdit`, `dragColumns` and `endless` props.
- **Kotlin and Android** (`packages/kotlin`, not on Maven Central yet): `plaidgrid-core`, the core in plain Kotlin, which passes the 191 shared cases for reading and showing a table (it does not edit yet), and `plaidgrid-compose`, the table for Jetpack Compose with Material 3: `rememberPlaidTable()` with rows in memory or from a server, and `PlaidTable` with cards on a phone, a table where there is room, search, sort, a filter form, columns, selection, pages and Show more, in English and Indonesian. An example app in `examples/android`.

### Changed

- The core package is a little larger (its size budget went from 15 to 17 kB, gzipped) for editing and pinned columns. Excel export is a separate import.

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

[Unreleased]: https://github.com/Rafli1709/plaidgrid/compare/v0.4.0...HEAD
[Kotlin 0.2.0]: https://github.com/Rafli1709/plaidgrid/releases/tag/kotlin-v0.2.0
[0.4.0]: https://github.com/Rafli1709/plaidgrid/releases/tag/v0.4.0
[0.3.1]: https://github.com/Rafli1709/plaidgrid/releases/tag/v0.3.1
[Kotlin 0.1.0]: https://github.com/Rafli1709/plaidgrid/releases/tag/kotlin-v0.1.0
[0.3.0]: https://github.com/Rafli1709/plaidgrid/releases/tag/v0.3.0
[0.2.0]: https://github.com/Rafli1709/plaidgrid/releases/tag/v0.2.0
[0.1.0]: https://github.com/Rafli1709/plaidgrid/releases/tag/v0.1.0
