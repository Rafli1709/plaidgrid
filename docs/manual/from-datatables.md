---
title: Coming from DataTables
---

# 11. Coming from DataTables

plaidgrid needs no jQuery, and the browser and the server read one definition. This table maps what you know.

| In DataTables | In plaidgrid |
|---|---|
| `new DataTable('#example')` on a printed table | [`enhance(table, { spec })`](rows.md#a-table-your-page-already-has-enhance), with `data-pg-col` and `data-pg-id` |
| `data: rows` | `source: localRows(rows)` |
| `ajax` with `serverSide: true` | `source: remoteRows({ load })` and a server adapter |
| `columns: [{ data: 'name', title: 'Name' }]` | `columns: [{ id: 'name', title: 'Name', kind: 'text' }]` |
| `orderable`, `searchable` | `sortable`, `searchable` on each column |
| `order: [[1, 'desc']]` | `sort: { default: '-client' }` |
| `pageLength`, `lengthMenu` | `paging: { size }`, `pageSizes` |
| `columns.render` | `render: { name: (cell, row) => node }` |
| `columnDefs: [{ visible: false }]` | `hidden: true` |
| `stateSave: true` | [`getState()` and `setState()`](from-code.md#remember-the-view) |
| `language` | `messages` and `locale` |
| Select extension | on by default (`selectable`) |
| Buttons: CSV, Excel | [`exportCsv()`](from-code.md#download-as-csv), [`exportXlsx()`](from-code.md#download-as-excel) |
| Editor (changing cells) | `editable` columns and [`save`](from-code.md#save-edits) |
| FixedColumns | [`pin`](features.md#columns) |
| ColReorder | drag a header, or the Columns menu |
| Scroller, infinite scroll | `endless: true` on phones (no virtual scrolling) |
| Responsive extension | cards below 640 px, built in |
| `table.on('order search page', ...)` | [`table.subscribe(...)`](from-code.md#know-what-happened) |
| `rows.add().draw()` | change your array, then `table.refresh()` |
| `ajax.reload()` | `table.refresh()` |
| `column(3).search('late')` | a filter in the definition, then `table.setFilter('status', 'late')` |

## The server side is different

DataTables sends `draw`, `start`, `length` and a long `columns[...]` list, and expects `recordsTotal`, `recordsFiltered` and `data`. plaidgrid sends readable words, `?q=ann&status=late&sort=-amount&page=2`, and expects `{ rows, total, page, perPage }`. You do not parse either by hand: the [Node](server-node.md) and [PHP](server-php.md) adapters check the query and give you safe SQL pieces.

## What plaidgrid does not have

Be sure you do not need these before you move:

- PDF and print buttons (CSV and Excel only)
- Adding and deleting rows in the table (Editor's create and remove)
- Row grouping, child rows
- Column totals in a footer
- Virtual scrolling
- Search panes and a query builder
- jQuery API and plug-ins

See [known limits](../limits.md) for what is planned.
