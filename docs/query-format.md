---
title: Query and answer format
---

# Query and answer format (v1)

The web table keeps its whole state in one query string. It is what it puts in the address with `syncUrl`, and what it sends to a server. The Node and PHP adapters read it by the same rules as the browser, so a link, a reload and a server all agree.

## The query

```
q=ann&status=open,late&min_amount=100000&sort=-due,client&page=2&per_page=50
```

| Parameter | Means |
|---|---|
| the search's name (`q`) | The search text, as one piece, in every searchable column |
| each filter's `name` | That filter's value; an `in` filter takes a comma list, or the name repeated once per value |
| `sort` | Up to `sort.maxColumns` sortable columns, comma separated, a minus for descending |
| `page` | 1 to 1,000,000 |
| `per_page` | 1 to `paging.maxSize` |

Any other name is ignored silently, so a page can keep its own parameters beside the table's. Names starting with `pg_` are kept for later versions.

**Wrong values are left out, not thrown.** A value that is not allowed, too long, of the wrong kind, or a sort on an unknown column is skipped, and the rest of the query still works. Each one is reported with a code:

| Code | When |
|---|---|
| `bad_value` | Not a value of the column's kind, not valid UTF-8, a NUL character, or a single-value parameter given twice |
| `not_allowed` | Not one of the column's `allowed` values |
| `too_long` | Text over 200 characters (100 for `contains` and `starts`), or a search over `search.maxLength` |
| `too_many` | An `in` list over 50 values |
| `bad_sort` | Anything wrong in `sort`; the default sort is used |
| `bad_page` | `page` is not 1 to 1,000,000; page 1 is used |
| `bad_per_page` | `per_page` is nonsense; the default size is used |
| `per_page_capped` | `per_page` above `paging.maxSize`; the most is used |
| `too_many_rows` | Browser only: more rows in `localRows` than `memoryLimit` |

A page past the end moves to the last page.

**The normal form.** `toQuery()` in the core, `query` from the Node adapter and `toQuery()` in PHP write the same text: the search, then the filters in definition order, then sort, page and per_page, with defaults left out and values in their normal form (`030` is `30`, `2.50` is `2.5`, `YES` is `true`). Everything but `A-Z a-z 0-9 - . _ ~` is percent-encoded, so a space is `%20`.

The full rules, with every edge, are in [`spec/README.md`](https://github.com/Rafli1709/plaidgrid/blob/main/spec/README.md#the-rules-the-cases-pin).

## The answer

A server answers one page as JSON:

```json
{
  "v": 1,
  "rows": [{ "no": "INV-0042", "client": "Toko Buku Pena", "status": "late", "due": "2026-11-30", "amount": "1250000.00" }],
  "total": 133,
  "page": 2,
  "perPage": 20,
  "ignored": [{ "param": "status", "code": "not_allowed", "reason": "..." }]
}
```

| Field | What it is |
|---|---|
| `v` | `1` |
| `rows` | The rows of the page, keyed by column id |
| `total` | How many rows match, over all pages |
| `page`, `perPage` | The page that was read and its size |
| `ignored` | What the server left out, as above |

Values are in the form the core reads: decimals and whole numbers past 2^53 as text, dates as `YYYY-MM-DD`, yes/no as `true` and `false`. `respond()` in both adapters does this for you from what a database driver returns.

If the answer's page is past the end (rows were deleted since), the core asks once more for the last page.

## Upgrading a printed table

A `<table>` a server printed can say where its JSON is, so `enhance()` takes it over without asking for the printed page again:

| Attribute | On | What it holds |
|---|---|---|
| `data-pg-src` | `<table>` | The address of the JSON answer |
| `data-pg-total` | `<table>` | The total the server counted |
| `data-pg-query` | `<table>` | The printed page's query, in normal form |
| `data-pg-col` | each `<th>` | The column id |
| `data-pg-id` | each `<tr>` | The row id |
| `data-pg-value` | a `<td>` | The raw value, when the cell shows formatted text |
| `data-pg-for` | a pager or form | The table's id; hidden once the web table is drawn |

`enhanceAttributes()` in both adapters writes the first three, escaped for HTML.
