---
title: plaidgrid
---

# plaidgrid

A free MIT table for the web, phones and servers. One headless TypeScript core decides what a table shows, a ready-made web table draws it as real HTML, and Node and PHP adapters answer the same query on the server. Every feature is free, with no paid tier.

**Try it:** the [playground](playground/) is the invoices demo: 133 invented invoices with search, sort, filters, selection, a pager and a phone card view, in English or Indonesian.

## What you get

- **One definition for every side.** A table is plain JSON. The browser, the Node adapter and the PHP adapter read the same file, so a filter means the same thing everywhere.
- **A real HTML table.** Sorting, search, filters, a columns menu, selection (also "all 133 matching"), a pager and page sizes, keyboard and screen reader friendly, with no framework.
- **Phones built in.** Below a width you choose, each row becomes a card, with bottom sheets for sort and filters and a Show more button.
- **Works with a page your server prints.** `enhance()` takes over a `<table>` a PHP page printed, also one the server paged, and with JavaScript off the printed page still works.
- **Safe by default.** Cell text is always written as text, every server value is checked and bound as a parameter, and CSV cells are guarded against spreadsheet formulas.
- **Pinned by shared test cases.** 191 JSON cases, worked out by a separate Python implementation, run against the core and both server adapters.

## Pick a package

| You want | Use |
|---|---|
| A finished table in any web page | [`@plaidgrid/dom`](web-table.md) (it brings `@plaidgrid/core`) |
| Your own markup or framework, with plaidgrid's state, sorting, filters and paging | [`@plaidgrid/core`](core.md) |
| A Node server that answers the table's query from MySQL, PostgreSQL or SQLite | [`@plaidgrid/server`](servers.md#node) |
| A PHP page or API that does the same with PDO | [`plaidgrid/plaidgrid`](servers.md#php) |

## Pages

1. [Getting started](getting-started.md): install, a first table, and the three common setups.
2. [The table definition](definition.md): columns, kinds, formats, filters, sort and paging.
3. [The web table](web-table.md): `mount`, `enhance`, the card view, styling and accessibility.
4. [The core](core.md): the headless API for your own markup.
5. [Servers](servers.md): the Node and PHP adapters.
6. [Query and answer format](query-format.md): what the browser sends and what a server answers.
7. [Known limits](limits.md): what v0.1 does not do yet, and where databases differ.

Each package also has a full reference in its own README in the repository.

## Status

Version 0.1.0. The core, the web table with its card view, the Node adapter and the PHP adapter are built and tested in Chromium, Firefox and WebKit, on Node 22 and 24, PHP 8.1 to 8.4, MySQL 8, PostgreSQL 16 and SQLite. A React wrapper comes before 1.0. See the [changelog](https://github.com/Rafli1709/plaidgrid/blob/main/CHANGELOG.md).
