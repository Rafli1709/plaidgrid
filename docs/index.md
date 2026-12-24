---
title: plaidgrid
---

# plaidgrid

A free MIT table for the web, phones and servers. One headless TypeScript core decides what a table shows, a ready-made web table draws it as real HTML, and Node and PHP adapters answer the same query on the server. Every feature is free, with no paid tier.

**Start here:**

- **[The manual](manual/index.md)** goes step by step, from a first table in one HTML file to server rows with Node or PHP.
- **[The examples](examples/)** are working tables, each with the code that draws it.
- **[The playground](playground/)** is the invoices demo: 133 invented invoices with search, sort, filters, selection, a pager and a phone card view, in English or Indonesian.

## What you get

- **One definition for every side.** A table is plain JSON. The browser, the Node adapter and the PHP adapter read the same file, so a filter means the same thing everywhere.
- **A real HTML table.** Sorting, search, filters, a columns menu, selection (also "all 133 matching"), a pager and page sizes, keyboard and screen reader friendly, with no framework.
- **Phones built in.** Below a width you choose, each row becomes a card, with bottom sheets for sort and filters and a Show more button, or endless scrolling.
- **Editing, pinned columns and Excel.** Columns you mark can be changed in place, checked by the same rules on every side; columns can stay in place while the rest scrolls; the rows can be saved as `.xlsx` or CSV.
- **Works with a page your server prints.** `enhance()` takes over a `<table>` a PHP page printed, also one the server paged, and with JavaScript off the printed page still works.
- **Safe by default.** Cell text is always written as text, every server value is checked and bound as a parameter, and CSV cells are guarded against spreadsheet formulas.
- **Pinned by shared test cases.** 226 JSON cases, worked out by a separate Python implementation, run against the core and both server adapters.

## Pick a package

| You want | Use |
|---|---|
| A finished table in any web page | [`@plaidgrid/dom`](web-table.md) (it brings `@plaidgrid/core`) |
| Your own markup or framework, with plaidgrid's state, sorting, filters and paging | [`@plaidgrid/core`](core.md) |
| The table in a React app, or a hook for your own JSX | [`@plaidgrid/react`](react.md) |
| The table in a Vue, Svelte or Angular app | [`@plaidgrid/vue`, `svelte` or `angular`](frameworks.md) |
| A table written in HTML, as a custom element | [`<plaid-grid>`](web-table.md#the-plaid-grid-element) |
| A Node server that answers the table's query from MySQL, PostgreSQL or SQLite | [`@plaidgrid/server`](servers.md#node) |
| A PHP page or API that does the same with PDO | [`plaidgrid/plaidgrid`](servers.md#php) |

## Reference

1. [The table definition](definition.md): columns, kinds, formats, filters, sort and paging.
2. [The web table](web-table.md): `mount`, `enhance`, the card view, styling and accessibility.
3. [The core](core.md): the headless API for your own markup.
4. [React](react.md): the table as a component, and the hook.
5. [Vue, Svelte and Angular](frameworks.md): the same component in each.
6. [Servers](servers.md): the Node and PHP adapters.
7. [Query and answer format](query-format.md): what the browser sends and what a server answers.
8. [Known limits](limits.md): what plaidgrid does not do yet, and where databases differ.

In a hurry? [Quick start](getting-started.md) puts install and the three common setups on one page. Each package also has a full reference in its own README in the repository.

## Status

Version 0.2.0 is out, without editing, Excel export, pinned and dragged columns, endless cards, the `<plaid-grid>` element or the Vue, Svelte and Angular packages, which come with 0.3.0. The core, the web table with its card view, the framework packages, the Node adapter and the PHP adapter are built and tested in Chromium, Firefox and WebKit, on Node 22 and 24, React 18 and 19, PHP 8.1 to 8.4, MySQL 8, PostgreSQL 16 and SQLite. See the [changelog](https://github.com/Rafli1709/plaidgrid/blob/main/CHANGELOG.md).
