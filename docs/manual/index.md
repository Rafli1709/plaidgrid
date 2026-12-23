---
title: Start here
---

# Manual: start here

plaidgrid draws data tables: rows you can **search, sort, filter, page through, select and export**. It works in any web page, with no framework, and it turns the rows into cards on a phone. It is free (MIT licence), with no paid tier.

This manual goes step by step. You only need to read the chapters on your path.

## Which path is yours?

| Your situation | Read |
|---|---|
| I want to try it, today, with a few rows | [1. Your first table](first-table.md) |
| My rows are already in the page or come from a file or API (up to a few thousand) | chapters 1 to 6 |
| My rows are in a database and my server is **Node** | chapters 1, 2, then [7](server-node.md) |
| My rows are in a database and my server is **PHP** | chapters 1, 2, then [8](server-php.md) |
| My PHP page already prints an HTML table | [8. Server rows with PHP](server-php.md), section "A page PHP prints" |
| I use DataTables now | [11. Coming from DataTables](from-datatables.md) |

Prefer to see it running first? The [examples](../examples/) are working tables, each with its code.

## The idea in one picture

A table has three parts:

```
 your definition  ──►  the core  ──►  the web table
 (the columns,         (decides what       (draws it as
  as plain JSON)        to show)            real HTML)
```

1. **The definition** says which columns the table has, and what a visitor may do with each (search it, sort by it, filter by it). It is plain JSON, so your server can read the same file.
2. **The core** (`@plaidgrid/core`) holds the rows and the visitor's choices, and works out what should be on screen.
3. **The web table** (`@plaidgrid/dom`) draws that, and listens to clicks and typing.

On a server, an **adapter** (`@plaidgrid/server` for Node, `plaidgrid/plaidgrid` for PHP) reads the visitor's choices and gives you the pieces of a safe SQL query.

## What you need

- A text editor, such as [VS Code](https://code.visualstudio.com/).
- A current browser (Chrome, Edge, Firefox or Safari).
- Chapter 7 (Node): [Node.js](https://nodejs.org/) 22.13 or newer (the current LTS is a good choice).
- Chapter 8 (PHP): PHP 8.1 or newer with `mbstring` and `pdo_sqlite`. On Windows, [XAMPP](https://www.apachefriends.org/) has them.

## Words this manual uses

| Word | What it means |
|---|---|
| **row** | One thing in the table, such as one invoice, as an object: `{ no: 'INV-1', client: 'Ann', amount: '1500' }` |
| **column** | One property of a row that the table shows |
| **column id** | The name of that property: `client` |
| **definition** (also *spec*) | The JSON that describes the columns, filters, sorting and paging |
| **rowId** | The column whose value is different on every row, such as the invoice number. The table remembers selections by it |
| **source** | Where the rows come from: `localRows(rows)` for rows you have, `remoteRows(...)` for rows your server sends one page at a time |
| **table** | The object `createTable()` returns. It has methods such as `setSearch()` and `sortBy()` |
| **mount** | Draw the table into an element of your page |
| **enhance** | Take over an HTML `<table>` your page already has |
| **query** | The visitor's choices as text, such as `q=ann&sort=-amount&page=2` |

Ready? Go to [your first table](first-table.md).
