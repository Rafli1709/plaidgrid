---
title: The table definition
---

# The table definition

A table is defined once, as plain JSON (format v1). `defineTable(json)` in the core and `Table::fromJson($json)` in PHP check it the same way and throw at once, naming the field, when something cannot work: a duplicate column id, a filter on an unknown column, `contains` on a number, a filter named `sort`. The JSON Schema is [`spec/table.schema.json`](https://github.com/Rafli1709/plaidgrid/blob/main/spec/table.schema.json).

```json
{
  "v": 1,
  "rowId": "id",
  "columns": [ ... ],
  "search": { "name": "q", "maxLength": 100 },
  "filters": [ ... ],
  "sort": { "default": "-joined", "maxColumns": 3 },
  "paging": { "size": 20, "maxSize": 100 }
}
```

| Field | Needed | What it is |
|---|---|---|
| `v` | yes | Always `1` |
| `rowId` | yes | The id of an `int` or `text` column whose value is unique per row. Selection uses it, and it ends every sort, so equal rows keep one order on every page |
| `columns` | yes | At least one column (below) |
| `search` | no | The search box's parameter name (default `q`) and longest text (default 100, at most 200). On by default when a column is `searchable` |
| `filters` | no | What a visitor may filter by (below) |
| `sort` | no | `default`, like `"-due"` or `"client,-due"` (a minus sorts descending), and `maxColumns` (default 3) |
| `paging` | no | `size` (default 20) and `maxSize` (default 100), the most rows one page may ask for |

## Columns

| Field | What it is |
|---|---|
| `id` | 1 to 64 letters, digits or `_`, not starting with a digit. Rows are read as `row[id]` unless the core is given a getter |
| `title` | The header text |
| `kind` | `text`, `int`, `decimal`, `date` or `bool` (below) |
| `dbColumn` | Server only: the SQL column, `name` or `table.name`; defaults to `id` |
| `allowed` | Text only: the only values a filter accepts, like `["draft", "sent", "paid"]`. The web table offers them as check boxes |
| `sortable` | Can be sorted by |
| `sortBy` | `"allowed"`: sorts in the order of the `allowed` list instead of by the letters, so `["low", "medium", "high"]` sorts that way (since 0.4). Values that are not in the list come after it, and empty ones last, in both directions |
| `searchable` | Part of the search box (text columns only) |
| `align` | `start`, `center` or `end` |
| `format` | How a cell shows its value: `plain`, `number`, `decimal2`, `idr` or `percent` for numbers, `date` for dates. Uses `Intl` with the table's locale |
| `hidden` | Hidden at first; the columns menu can show it |
| `priority` | The phone card: `1` is the card's heading, `2` is shown, `3` is behind "More details" |
| `width` | Pixels, for the wide table |
| `editable` | A visitor can change it (since 0.3, see [Editing](#editing)). Not the `rowId` column |
| `required` | An editable column that cannot be emptied (since 0.3) |
| `pin` | `start` or `end`: the column stays in place while a wide table scrolls sideways (since 0.3) |

## Kinds

| Kind | A value in a query | Notes |
|---|---|---|
| `text` | Any text up to 200 characters (100 for `contains` and `starts`) | Trimmed; only the `allowed` values when given, with exact capitals |
| `int` | An optional minus and 1 to 18 digits | Compared exactly, also past 2^53 |
| `decimal` | An optional minus, 1 to 18 digits, an optional dot and 1 to 6 digits | Compared exactly, never as a float. Keep decimals as text in your rows if every digit matters |
| `date` | `YYYY-MM-DD`, a day that exists | No times or time zones in v1 |
| `bool` | `1`, `true`, `yes`, `on` or `0`, `false`, `no`, `off` | |

## Filters

```json
{ "name": "min_amount", "column": "amount", "op": "gte" }
```

`name` is the query parameter (not `sort`, `page`, `per_page`, the search's name, or anything starting with `pg_`). `column` is a column id. `op` is one of:

| Operator | Kinds | Means |
|---|---|---|
| `eq` | all | equal |
| `in` | text, int, decimal, date | one of a list, at most 50 values (`status=open,late`) |
| `gt`, `gte`, `lt`, `lte` | int, decimal, date | greater than, at least, less than, at most |
| `contains` | text | holds the text anywhere, ignoring capitals; `%`, `_` and `!` are plain signs |
| `starts` | text | starts with the text, the same way |

Filters combine with AND. A blank value means no filter. A wrong value is left out and reported, never thrown; see [Query and answer format](query-format.md).

## Editing

```json
{ "id": "email", "title": "Email", "kind": "text", "editable": true, "required": true }
```

The [web table](web-table.md#editing) offers a button on each cell of an editable column. The browser and both [server adapters](servers.md#saving-edits) check a new value by the same rules, and give it one normal form:

| Kind | A new value |
|---|---|
| `text` | Up to 10,000 characters; spaces at both ends are dropped; only the `allowed` values when given |
| `int`, `decimal`, `date`, `bool` | As in a query (above), with leading and trailing zeros dropped from numbers |

An empty value empties the cell (`null`), unless the column is `required`. A definition with `editable`, `required` or `pin` needs version 0.3 or later both in the browser and on the server.
