# plaidgrid spec folder

This folder is the real definition of plaidgrid's behaviour. The core, the Node adapter, the PHP adapter and every later port run the same files and must give the same answers. It is not published.

| Path | What it holds |
|---|---|
| `table.schema.json` | JSON Schema of a table definition (format v1) |
| `tables/people.table.json` | The definition the cases use: 12 columns, 18 filters covering all 8 operators, search, sort and paging |
| `data/people.json` | 40 invented rows (no real data): an empty value in every column, accents (André, Élodie), numbers inside text (Desk 2, Desk 10), values holding commas, `%`, `_` and `!`, text that looks like a formula, equal values that only the row id orders, negative and 18-digit decimals, 29 February 2028 |
| `cases/*.json` | The shared cases (234 today), one file per subject |
| `xlsx/*.sheet.xml` | The Excel sheets that the web core makes of the 40 rows, without the column widths: the Kotlin core must make the same cells. `node --conditions=source scripts/xlsx-sheets.ts` writes them (`npm run sheets` checks them in CI). `formats.table.json` is the definition of the second one, for the number formats the cases do not use |
| `tools/reference.py` | A plain, slow second implementation in Python that works out every expected answer |
| `tools/make_cases.py` | The hand-written case inputs; writes `cases/*.json` from them (`--check` in CI) |

## How the answers are made

The inputs of each case (its id, query, steps and tags) are written by hand in `tools/make_cases.py`. Every `expect` is computed by `tools/reference.py`, which shares no code with the TypeScript core. So a rule is pinned only when two separate implementations, in two languages, agree on it. Never edit `expect` by hand: change the reference or the input and run `python3 -I spec/tools/make_cases.py`.

## One case

```json
{
  "id": "filter.in-one-bad-value-drops-the-list",
  "query": "status=open,away&sort=name&per_page=5",
  "expect": {
    "ids": [3, 4, 1, 32, 33], "total": 40, "page": 1, "perPage": 5, "pages": 8, "from": 1, "to": 5,
    "window": [1, 2, 3, "…", 8],
    "ignored": [{ "param": "status", "code": "not_allowed" }],
    "query": "sort=name&per_page=5"
  },
  "tags": ["collation"]
}
```

An edit case holds a request `body`, `{ "id", "changes": { column: value } }`, in place of a query, and expects what `readEdit` makes of it: `{ "id", "changes", "problems": [{ "column", "code" }] }`.

`ids` are the rows of the page, in order. `ignored` lists what was left out, in reading order. `query` under `expect` is what toQuery writes back, which pins the normal form. Selection and CSV cases add `steps` (calls such as `selectAllMatching` or `exportCsv`, run in order after reading the query) and expect `selection` or `csv`.

## Tags and skipping

| Tag | Meaning | Who may skip it |
|---|---|---|
| `memory-only` | Natural text order, selection, CSV | Server adapters |
| `accents` | Search, contains or starts that must ignore accents or non-ASCII capitals | A dialect whose collation does not, named in its skip file |
| `collation` | Text order that depends on the database | Each dialect lists the ones it fails and why |

Each implementation keeps a `cases.skip.json` with the case id and a one-line reason. Its test run fails if a skipped case passes, or if an entry names a case that does not exist, so the list cannot rot. The server adapters (`packages/server`, `packages/php`) keep one list per database dialect, plus an `all` entry that skips the `memory-only` tag; MySQL 8 with `utf8mb4_0900_ai_ci` skips nothing, SQLite and PostgreSQL 16 skip 5 cases each for their text order and accents.

## The rules the cases pin

Reading a query (the same for a query text, URLSearchParams or a plain object such as `$_GET`):

1. Pieces are split on `&`; `+` is a space and `%XX` a byte; the bytes must be valid UTF-8 with no U+0000 (PostgreSQL cannot hold one in a text and fails on it), or the value is `bad_value` (for sort, page and per_page their own code). A name that does not decode, a name the definition does not know, and names starting with `pg_` are ignored silently.
2. Trimming removes only the ASCII blanks (space, tab, LF, VT, FF, CR). A blank value means no filter and is not reported.
3. A parameter that is not a list, given more than once, is `bad_value` (or `bad_sort`, `bad_page`, `bad_per_page`).
4. An `in` filter given once is a comma list; given more than once, each value is one item and is never split (so a value holding a comma is written as repeated parameters, and a single such value gets a blank second parameter: `city=Washington%2C%20D.C.&city=`). Blank items are dropped, duplicates are dropped, at most 50 items (`too_many`), and one wrong item drops the whole list.
5. Kinds: text at most 200 characters (100 for `contains` and `starts`; `too_long`), counted in code points, and only the allowed values when given (`not_allowed`, case-sensitive). int is an optional minus and 1 to 18 ASCII digits. decimal is an optional minus, 1 to 18 digits, and optionally a dot and 1 to 6 digits; compared exactly, never as a float. date is YYYY-MM-DD, year 0001 to 9999, and must exist. bool takes 1, true, yes, on and 0, false, no, off, in any ASCII capitals.
6. Search: the whole trimmed text as one piece, at most `search.maxLength` characters, in any searchable column, ignoring capitals and accents. `contains` and `starts` work the same way, and `%`, `_` and `!` are plain signs.
7. Sorting: `sort=-due,client`, at most `sort.maxColumns` columns, only sortable ones, each once, no blanks, no `+`, exact capitals. Anything else is `bad_sort` and gives the default. The row id ends every sort as the tie-breaker. Empty values come last in both directions. A column with `sortBy: "allowed"` sorts by the place of its value in `allowed`; values that are not in that list come after it, in both directions, ordered as text. Other text uses `Intl.Collator(locale, { numeric: true, sensitivity: 'base' })` in memory.
8. Paging: page 1 to 1,000,000 (`bad_page`, then page 1); per_page 1 to `paging.maxSize` (nonsense is `bad_per_page` and the default; too big is `per_page_capped` and the most). A page past the end moves to the last page, without a report.
9. The window shows the first page, the last page and two on each side of the current one; a gap of one page shows that page, a bigger gap shows `…`.
10. Every filter matches nothing on an empty value. Filters combine with AND.

Writing (the normal form): search, then the filters in definition order, then sort, page and per_page; defaults left out (the default sort, page 1, the default size). Values in their normal form (`030` is `30`, `2.50` is `2.5`, `YES` is `true`). Every byte but the unreserved signs of RFC 3986 (`A-Z a-z 0-9 - . _ ~`) is percent-encoded with capital hex digits, so a space is `%20`; a literal comma joins list items and sort columns.

CSV (memory only): RFC 4180, a CRLF after every line, a header line of titles, the visible columns in their current order. Raw values by default: the row's own text for decimals, YYYY-MM-DD for dates, `true` and `false`, nothing for an empty value. A text cell starting with `=`, `+`, `-`, `@`, a tab or a CR gets a leading `'`, and so does a cell of another kind whose value is not of that kind (`=1+1` in a number column); real numbers are left as they are.

Selection (memory only): by row id; it survives sorting and paging. `selectAllMatching()` keeps "all matching, except these ids"; changing the search or a filter turns it off but keeps the ids picked one by one.

Reading an edit (`readEdit` in the browser, both adapters and the Kotlin core): `changes` must be an object of column ids and values with at least one of them, else the whole request is refused (`bad_value`). The row id is a whole number for an `int` row id, else text. Only `editable` columns are taken (`not_editable` for others, unknown names too). A value is trimmed like a query value; empty is `null`, or `required` when the column is required. Text takes up to 10,000 characters and only the `allowed` values when given; the other kinds take what a query takes, in its normal form. An `int` sent as a JSON number must be exact (within ±(2^53 − 1)), so send larger ones as text.
