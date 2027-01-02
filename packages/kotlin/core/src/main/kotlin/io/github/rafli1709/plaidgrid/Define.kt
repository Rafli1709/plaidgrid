// SPDX-License-Identifier: MIT
// defineTable(): checks a table definition once, where the screen is written, and throws at once, naming the field, when it
// cannot work.

package io.github.rafli1709.plaidgrid

/** A definition that cannot work. [field] is the place: columns[2].format. */
public class TableSpecError(public val field: String, why: String) : IllegalArgumentException("$field: $why")

private val NAME = Regex("[A-Za-z_][A-Za-z0-9_]{0,63}")
private val DB_COLUMN = Regex("[A-Za-z_][A-Za-z0-9_]{0,63}(\\.[A-Za-z_][A-Za-z0-9_]{0,63})?")
private val NUMBERS = setOf(Kind.INT, Kind.DECIMAL)
private val RESERVED = setOf("sort", "page", "per_page")
private val COLUMN_KEYS = setOf("id", "title", "kind", "dbColumn", "allowed", "sortBy", "sortable", "searchable", "align", "format", "hidden", "priority", "width", "editable", "required", "pin")
private const val SIZE_MAX = 1000

/** Checks a definition given as JSON text. Throws [TableSpecError], naming the place, when it cannot work. */
public fun defineTable(json: String): TableSpec = define(Json.parse(json))

/** Checks a definition given as maps, lists, texts and numbers, as any JSON library reads it. */
public fun defineTable(spec: Map<String, Any?>): TableSpec = define(spec)

private fun define(json: Any?): TableSpec {
    val spec = record(json, "table")
    onlyKeys(spec, setOf("v", "rowId", "columns", "search", "filters", "sort", "paging"), "table")
    if (wholeOf(spec["v"]) != 1L) throw TableSpecError("v", "must be 1 (this is plaidgrid format v1)")

    val rawColumns = list(spec["columns"], "columns")
    if (rawColumns.isEmpty()) throw TableSpecError("columns", "needs at least one column")
    val columns = ArrayList<Column>()
    rawColumns.forEachIndexed { i, raw -> columns.add(column(raw, "columns[$i]", columns)) }

    val rowId = columns.find { it.id == spec["rowId"] } ?: throw TableSpecError("rowId", "must name one of the columns")
    if (rowId.kind != Kind.INT && rowId.kind != Kind.TEXT) throw TableSpecError("rowId", "the row id column must be an int or text column")
    if (rowId.editable) throw TableSpecError("columns[${columns.indexOf(rowId)}].editable", "the row id cannot be edited")

    val searchable = columns.any { it.searchable }
    var search = if (searchable) Search("q", 100) else null
    if ("search" in spec) {
        val s = record(spec["search"], "search")
        onlyKeys(s, setOf("name", "maxLength"), "search")
        if (!searchable) throw TableSpecError("search", "needs at least one searchable column")
        val name = if ("name" in s) name(s["name"], "search.name").also { paramName(it, "search.name") } else "q"
        search = Search(name, if ("maxLength" in s) whole(s["maxLength"], 1, 200, "search.maxLength") else 100)
    }

    val filters = ArrayList<Filter>()
    if ("filters" in spec) list(spec["filters"], "filters").forEachIndexed { i, raw -> filters.add(filter(raw, "filters[$i]", columns, search, filters)) }

    var maxSort = 3
    var defaultSort = emptyList<SortItem>()
    if ("sort" in spec) {
        val s = record(spec["sort"], "sort")
        onlyKeys(s, setOf("default", "maxColumns"), "sort")
        if ("maxColumns" in s) maxSort = whole(s["maxColumns"], 1, 3, "sort.maxColumns")
        if ("default" in s) {
            val text = s["default"] as? String ?: throw TableSpecError("sort.default", "must be text like \"-due\" or \"client,-due\"")
            defaultSort = parseSort(text, columns, maxSort) ?: throw TableSpecError("sort.default", "must name sortable columns, at most $maxSort, each once, like \"-due\"")
        }
    }

    var size = 20
    var maxSize = 100
    if ("paging" in spec) {
        val p = record(spec["paging"], "paging")
        onlyKeys(p, setOf("size", "maxSize"), "paging")
        if ("size" in p) size = whole(p["size"], 1, SIZE_MAX, "paging.size")
        maxSize = if ("maxSize" in p) whole(p["maxSize"], size, SIZE_MAX, "paging.maxSize") else maxOf(size, 100)
    }
    return TableSpec(rowId.id, columns, search, filters, defaultSort, maxSort, size, maxSize)
}

private fun column(raw: Any?, where: String, before: List<Column>): Column {
    val c = record(raw, where)
    onlyKeys(c, COLUMN_KEYS, where)
    val id = name(c["id"], "$where.id")
    if (before.any { it.id == id }) throw TableSpecError("$where.id", "the column \"$id\" is given twice")
    val title = c["title"] as? String
    if (title.isNullOrEmpty()) throw TableSpecError("$where.title", "must be text that is not empty")
    val kind = oneOf(c["kind"], Kind.entries, "$where.kind") { it.wire }
    val sortable = flag(c, "sortable", where)
    val searchable = flag(c, "searchable", where)
    val hidden = flag(c, "hidden", where)
    val editable = flag(c, "editable", where)
    val required = flag(c, "required", where)
    val align = if ("align" in c) oneOf(c["align"], Align.entries, "$where.align") { it.name.lowercase() } else if (kind in NUMBERS) Align.END else Align.START
    val format = if ("format" in c) oneOf(c["format"], Format.entries, "$where.format") { it.wire } else when (kind) {
        in NUMBERS -> Format.NUMBER
        Kind.DATE -> Format.DATE
        else -> Format.PLAIN
    }
    if (searchable && kind != Kind.TEXT) throw TableSpecError("$where.searchable", "only a text column can be part of the search")
    if (required && !editable) throw TableSpecError("$where.required", "is for an editable column")
    if (format == Format.DATE && kind != Kind.DATE) throw TableSpecError("$where.format", "the format \"date\" is for date columns")
    if (format != Format.DATE && format != Format.PLAIN && kind !in NUMBERS) throw TableSpecError("$where.format", "the format \"$format\" is for int and decimal columns")
    // Only a server uses dbColumn, but a wrong one is named here too, so that the definition fails in one place everywhere.
    if ("dbColumn" in c && (c["dbColumn"] as? String)?.let { DB_COLUMN.matches(it) } != true) throw TableSpecError("$where.dbColumn", "must be a column name, or table.column")
    val allowed = if ("allowed" !in c) null else {
        if (kind != Kind.TEXT) throw TableSpecError("$where.allowed", "a list of allowed values is only for text columns")
        allowedList(c["allowed"], "$where.allowed")
    }
    val sortBy = if ("sortBy" in c) oneOf(c["sortBy"], SortBy.entries, "$where.sortBy") { it.wire } else null
    if (sortBy != null && allowed == null) throw TableSpecError("$where.sortBy", "needs the list of allowed values")
    val priority = if ("priority" in c) wholeOf(c["priority"])?.takeIf { it in 1..3 }?.toInt() ?: throw TableSpecError("$where.priority", "must be 1, 2 or 3") else null
    val width = if ("width" !in c) null else (c["width"] as? Number)?.toDouble()?.takeIf { it > 0 && !it.isInfinite() } ?: throw TableSpecError("$where.width", "must be a number of pixels above 0")
    val pin = if ("pin" in c) oneOf(c["pin"], Pin.entries, "$where.pin") { it.wire } else null
    return Column(id, title, kind, allowed, sortable, searchable, align, format, hidden, priority, width, editable, required, pin, sortBy)
}

private fun filter(raw: Any?, where: String, columns: List<Column>, search: Search?, before: List<Filter>): Filter {
    val f = record(raw, where)
    onlyKeys(f, setOf("name", "column", "op"), where)
    val name = name(f["name"], "$where.name")
    paramName(name, "$where.name")
    if (name == search?.name) throw TableSpecError("$where.name", "is the name of the search")
    if (before.any { it.name == name }) throw TableSpecError("$where.name", "the filter \"$name\" is given twice")
    val column = columns.find { it.id == f["column"] } ?: throw TableSpecError("$where.column", "is not one of the columns")
    val op = oneOf(f["op"], Op.entries, "$where.op") { it.wire }
    val kind = column.kind
    if ((op == Op.CONTAINS || op == Op.STARTS) && kind != Kind.TEXT) throw TableSpecError("$where.op", "$op needs a text column, not $kind")
    if (op in setOf(Op.GT, Op.GTE, Op.LT, Op.LTE) && kind !in NUMBERS && kind != Kind.DATE) throw TableSpecError("$where.op", "$op needs an int, decimal or date column, not $kind")
    if (op == Op.IN && kind == Kind.BOOL) throw TableSpecError("$where.op", "in is not for a bool column: use eq")
    return Filter(name, column.id, op)
}

/** Reads "-due,client": the columns must be sortable, each once, at most [most]. Null when it is not like that. */
internal fun parseSort(text: String, columns: List<Column>, most: Int): List<SortItem>? {
    val tokens = text.split(',')
    if (tokens.size > most) return null
    val out = tokens.map { SortItem(it.removePrefix("-"), it.startsWith('-')) }
    if (out.map { it.column }.toSet().size != out.size || !out.all { s -> columns.any { it.id == s.column && it.sortable } }) return null
    return out
}

internal fun sortText(sort: List<SortItem>): String = sort.joinToString(",") { (if (it.desc) "-" else "") + it.column }

@Suppress("UNCHECKED_CAST")
private fun record(value: Any?, where: String): Map<String, Any?> = value as? Map<String, Any?> ?: throw TableSpecError(where, "must be an object")

private fun list(value: Any?, where: String): List<Any?> = value as? List<Any?> ?: throw TableSpecError(where, "must be a list")

private fun onlyKeys(value: Map<String, Any?>, keys: Set<String>, where: String) {
    value.keys.find { it !in keys }?.let { throw TableSpecError(if (where == "table") it else "$where.$it", "is not a field of a plaidgrid v1 definition") }
}

private fun name(value: Any?, where: String): String =
    (value as? String)?.takeIf { NAME.matches(it) } ?: throw TableSpecError(where, "must be 1 to 64 letters, digits or _, not starting with a digit")

private fun paramName(value: String, where: String) {
    if (value in RESERVED) throw TableSpecError(where, "\"$value\" is used by the table itself (sort, page, per_page)")
    if (value.startsWith("pg_")) throw TableSpecError(where, "names starting with pg_ are kept for later versions")
}

private fun <T> oneOf(value: Any?, options: List<T>, where: String, wire: (T) -> String): T =
    options.find { wire(it) == value } ?: throw TableSpecError(where, "must be one of " + options.joinToString(", ") { wire(it) })

private fun flag(c: Map<String, Any?>, key: String, where: String): Boolean =
    if (key in c) c[key] as? Boolean ?: throw TableSpecError("$where.$key", "must be true or false") else false

internal fun wholeOf(value: Any?): Long? = (value as? Number)?.let { n -> n.toDouble().takeIf { it == Math.floor(it) && Math.abs(it) <= 9007199254740991.0 }?.toLong() }

private fun whole(value: Any?, min: Int, max: Int, where: String): Int =
    wholeOf(value)?.takeIf { it in min..max }?.toInt() ?: throw TableSpecError(where, "must be a whole number from $min to $max")

private fun allowedList(value: Any?, where: String): List<String> {
    val raw = list(value, where)
    if (raw.isEmpty()) throw TableSpecError(where, "needs at least one value")
    val out = ArrayList<String>()
    raw.forEachIndexed { i, v ->
        if (v !is String || v == "" || trimAscii(v) != v) throw TableSpecError("$where[$i]", "must be text that is not empty and has no blank at its ends")
        if (v in out) throw TableSpecError("$where[$i]", "the value \"$v\" is given twice")
        out.add(v)
    }
    return out
}
