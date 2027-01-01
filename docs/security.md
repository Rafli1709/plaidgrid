---
title: Security, and what was checked
---

# Security, and what was checked

This page says what plaidgrid protects, how that was checked, what was found, and what was **not** checked. It describes version 0.3.1, on 2 January 2027, and what was found since.

Everything here was done by the project itself. **No outside person or company has reviewed it.** The code, its tests and the review were done with the help of AI tools.

## What plaidgrid protects

| Danger | What stops it |
|---|---|
| A visitor's text changes the SQL | Column names come only from your definition, and every value is a bound parameter. Nothing a visitor types goes into the SQL text. |
| A cell runs a script in the page | The table sets cell text as text, never as HTML. No option takes an HTML string. |
| A visitor asks for more than you allow | Unknown columns, values outside `allowed`, and sorting or filtering a column that does not permit it are refused. A page never holds more than `paging.maxSize` rows, and searches, filter values and lists have a longest size. |
| A cell runs as a formula in a spreadsheet | In a CSV file, a value that starts like a formula gets a `'` in front; real numbers are left as they are. An Excel file holds plain values, no formulas. |
| A harmful package comes along | The core and the PHP package need no other package. The others need only plaidgrid's own, the framework you use and, for Angular, its `tslib`. |

## What was checked

| Check | Result |
|---|---|
| Node tests | 669 pass, 2 skipped (they need a real MySQL or PostgreSQL) |
| PHP tests | 270 pass, 2 skipped (the same reason) |
| Cases shared by the browser core and the server adapters, many of them broken or unfriendly input | 231 |
| The adapters against real MySQL 8, PostgreSQL 16 and SQLite, and the web table in Chromium, Firefox and WebKit | pass, on GitHub, last run on 2 January 2027 |
| A test that puts SQL in a search, a filter and a sort | none of it reaches the SQL text, for all three databases |
| A test that reads the web table's source for `innerHTML`, `eval` and the like | none; the test fails if one appears |
| `npm audit` of everything used to build and test | no known problem |
| GitHub's code scanning (CodeQL) of the TypeScript and JavaScript, on since 2 January 2027 | one slow spot, below; three remarks about scripts that are not in any package |
| A review of the code, looking for what a stranger could send | three problems, below |

To run them yourself: `npm ci`, `npm run check`, `npm run test:php` and `npm audit`.

## What the review found

All three are fixed in 0.3.1, each with a test that failed before the fix. **Versions before 0.3.1 have them, so please update.**

1. **A NUL character (`%00`) in a search or text filter** was passed on to the database. PostgreSQL refuses such a value, so a visitor could make that request fail. It is now a `bad_value`, like other bad input.
2. **A formula in a number, date or yes/no column** of a CSV file was not guarded; only text columns were. It needed a value that was not of its column's kind.
3. **The link to the plain page** could point to another site when the page's own path started with `//`.

Code scanning found one more, **not in a release yet**: a row whose number column holds a text with very many zeros (100,000, say) took seconds to read. A visitor's filter or edit cannot do this, since those refuse so long a number at once; the value has to be in your own data.

None of them let a visitor change the SQL or read rows they should not see.

## What stays your job

- **Who may see what.** plaidgrid has no logins. Check the visitor in your own code, and add your own condition to the query for rows that belong to somebody.
- **The columns you send.** `respond()` sends every property of a row, also one that is not in the definition. Select only what the visitor may see.
- **Saving.** Check in your own code that this visitor may change this row, and protect the address against requests from other sites (CSRF).
- **Links you draw yourself.** When a `render` function makes a link from a value, check that it starts with `https://` or is a path on your site.

## What was not checked

- No review by an outside security expert.
- No long runs with random input (fuzzing).
- Code scanning does not cover the PHP and Kotlin code.
- A search uses `LIKE`, which is slow on a very large table. plaidgrid does not limit how often a visitor may search; your server has to.

## Found something?

Please report it privately: [how to report a security problem](https://github.com/Rafli1709/plaidgrid/blob/main/SECURITY.md).
