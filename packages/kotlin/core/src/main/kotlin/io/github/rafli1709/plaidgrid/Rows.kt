// SPDX-License-Identifier: MIT
// Matching and ordering rows in memory, by the same rules the server adapters turn into SQL; page numbers, the text of cells, CSV.

package io.github.rafli1709.plaidgrid

import java.math.BigDecimal
import java.math.RoundingMode
import java.text.NumberFormat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Currency
import java.util.Locale

internal fun isEmpty(value: Any?): Boolean = value == null || value == ""

/** A row's value in the form its kind compares by: text, a decimal text in normal form, YYYY-MM-DD, or a boolean. */
private fun comparable(column: Column, value: Any?): Any? = if (isEmpty(value)) null else when (column.kind) {
    Kind.INT, Kind.DECIMAL -> numberText(value)
    Kind.DATE -> dateText(value)
    Kind.BOOL -> boolValue(value)
    Kind.TEXT -> value.toString()
}

private fun order(kind: Kind, a: Any, b: Any): Int = when (kind) {
    Kind.INT, Kind.DECIMAL -> compareDecimal(a as String, b as String)
    Kind.BOOL -> (a as Boolean).compareTo(b as Boolean)
    else -> (a as String).compareTo(b as String)
}

/** A test for one row, made once per query so the folded search text is worked out only once. */
internal fun <Row> matcher(spec: TableSpec, state: QueryState, read: (Row, String) -> Any?): (Row) -> Boolean {
    val tests = ArrayList<(Row) -> Boolean>()
    val needle = fold(state.search)
    if (needle != "") {
        val searchable = spec.columns.filter { it.searchable }
        tests.add { row -> searchable.any { c -> read(row, c.id).let { !isEmpty(it) && needle in fold(it.toString()) } } }
    }
    for (filter in spec.filters) {
        val wanted = state.filters[filter.name] ?: continue
        val column = spec.column(filter.column)
        val first = wanted.first()
        val folded = fold(first)
        val values: List<Any> = if (column.kind == Kind.BOOL) wanted.map { it == "true" } else wanted
        tests.add { row ->
            val v = comparable(column, read(row, column.id))
            v != null && when (filter.op) {
                Op.EQ, Op.IN -> values.any { order(column.kind, v, it) == 0 }
                Op.GT -> order(column.kind, v, first) > 0
                Op.GTE -> order(column.kind, v, first) >= 0
                Op.LT -> order(column.kind, v, first) < 0
                Op.LTE -> order(column.kind, v, first) <= 0
                Op.CONTAINS -> folded in fold(v as String)
                Op.STARTS -> fold(v as String).startsWith(folded)
            }
        }
    }
    return { row -> tests.all { it(row) } }
}

/** The order of rows: the chosen sort or the default, then the row id; empty values last in both directions. */
internal fun <Row> comparator(spec: TableSpec, sort: List<SortItem>?, read: (Row, String) -> Any?, text: Comparator<String>): Comparator<Row> {
    val chosen = sort ?: spec.defaultSort
    val full = (if (chosen.any { it.column == spec.rowId }) chosen else chosen + SortItem(spec.rowId)).map { spec.column(it.column) to it.desc }
    return Comparator { a, b ->
        for ((column, desc) in full) {
            val x = comparable(column, read(a, column.id))
            val y = comparable(column, read(b, column.id))
            if (x == null && y == null) continue
            if (x == null) return@Comparator 1
            if (y == null) return@Comparator -1
            val allowed = column.allowed
            if (column.sortBy == SortBy.ALLOWED && allowed != null) {
                val i = allowed.indexOf(x)
                val j = allowed.indexOf(y)
                // Values that are not in the list come after it in both directions, by their letters.
                if (i != j) return@Comparator if (i < 0) 1 else if (j < 0) -1 else if (desc) j - i else i - j
            }
            val c = if (column.kind == Kind.TEXT) text.compare(x as String, y as String) else order(column.kind, x, y)
            if (c != 0) return@Comparator if (desc) -c else c
        }
        0
    }
}

/**
 * Text order without a library: capitals and accents do not count, and numbers inside text go by their value (Item 2 before
 * Item 10). It suits languages in the Latin alphabet; on Android, plaidgrid-compose uses the phone's own ICU order instead,
 * the one browsers use.
 */
public object NaturalOrder : Comparator<String> {
    override fun compare(a: String, b: String): Int {
        val x = fold(a)
        val y = fold(b)
        var i = 0
        var j = 0
        while (i < x.length && j < y.length) {
            if (x[i] in '0'..'9' && y[j] in '0'..'9') {
                val m = x.substring(i).takeWhile { it in '0'..'9' }
                val n = y.substring(j).takeWhile { it in '0'..'9' }
                val c = m.trimStart('0').let { p -> n.trimStart('0').let { q -> if (p.length != q.length) p.length.compareTo(q.length) else p.compareTo(q) } }
                if (c != 0) return c
                i += m.length
                j += n.length
                continue
            }
            if (x[i] != y[j]) return rank(x[i]).compareTo(rank(y[j])).let { if (it != 0) it else x[i].compareTo(y[j]) }
            i++
            j++
        }
        return (x.length - i).compareTo(y.length - j)
    }

    /** Blanks, then signs, then digits, then letters. */
    private fun rank(c: Char): Int = if (c.isWhitespace()) 0 else if (c.isLetter()) 3 else if (c.isDigit()) 2 else 1
}

// ----- pages -----

/** The number of pages: at least 1, so an empty result still has page 1. */
public fun pageCount(total: Int, perPage: Int): Int = maxOf(1, (total + perPage - 1) / perPage)

/** The first page, the last page and two on each side of the current one; a gap of one page shows that page, a bigger gap is null. */
public fun pageWindow(current: Int, pages: Int): List<Int?> {
    val shown = (listOf(1) + (maxOf(2, current - 2)..minOf(pages, current + 2)) + pages).distinct()
    val out = ArrayList<Int?>()
    for (n in shown) {
        val before = out.lastOrNull()
        if (before != null && n - before == 2) out.add(n - 1) else if (before != null && n - before > 2) out.add(null)
        out.add(n)
    }
    return out
}

// ----- the text of cells -----

/** Raw text of a row's value: a number in normal form, a date as YYYY-MM-DD, true or false, else the text itself. Empty is "". */
public fun rawText(column: Column, value: Any?): String {
    if (isEmpty(value)) return ""
    return when (column.kind) {
        Kind.INT, Kind.DECIMAL -> value as? String ?: numberText(value)
        Kind.DATE -> dateText(value)
        Kind.BOOL -> boolValue(value)?.toString()
        Kind.TEXT -> null
    } ?: value.toString()
}

/** How a column's cells read in a locale: 1.250.000,50, Rp 1.250.000,00, 24 Des 2026. */
internal fun formatter(column: Column, locale: Locale): (Any?) -> String {
    if (column.format == Format.PLAIN || column.kind == Kind.TEXT || column.kind == Kind.BOOL) return { rawText(column, it) }
    if (column.format == Format.DATE) {
        val f = DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale)
        return { v -> dateText(v)?.let { f.format(LocalDate.parse(it)) } ?: rawText(column, v) }
    }
    val f = when (column.format) {
        Format.IDR -> NumberFormat.getCurrencyInstance(locale).apply {
            currency = Currency.getInstance("IDR")
            minimumFractionDigits = 2
            maximumFractionDigits = 2
        }
        Format.PERCENT -> NumberFormat.getPercentInstance(locale).apply { maximumFractionDigits = 2 }
        Format.DECIMAL2 -> NumberFormat.getNumberInstance(locale).apply {
            minimumFractionDigits = 2
            maximumFractionDigits = 2
        }
        else -> NumberFormat.getNumberInstance(locale).apply { maximumFractionDigits = if (column.kind == Kind.DECIMAL) 6 else 0 }
    }
    f.roundingMode = RoundingMode.HALF_UP
    return { v -> numberText(v)?.let { f.format(BigDecimal(it)) } ?: rawText(column, v) }
}

// ----- CSV -----

private fun csvCell(text: String, guard: Boolean): String {
    // A cell that a spreadsheet would run as a formula gets a leading '.
    val out = if (guard && text != "" && text[0] in "=+-@\t\r") "'$text" else text
    return if (out.any { it in "\",\r\n" }) "\"" + out.replace("\"", "\"\"") + "\"" else out
}

/** The whole file: a header line of titles, then one line per row, each line ending in CRLF (RFC 4180). */
internal fun csvText(columns: List<Column>, rows: List<List<Any?>>, bom: Boolean, text: (Column, Any?) -> String): String = buildString {
    if (bom) append('\ufeff')
    append(columns.joinToString(",") { csvCell(it.title, true) }).append("\r\n")
    // a value that is not of its column's kind, such as a formula in a number column, is no safer than a text
    fun guard(c: Column, v: Any?) = c.kind == Kind.TEXT || comparable(c, v) == null
    for (row in rows) append(row.withIndex().joinToString(",") { (i, v) -> csvCell(text(columns[i], v), guard(columns[i], v)) }).append("\r\n")
}
