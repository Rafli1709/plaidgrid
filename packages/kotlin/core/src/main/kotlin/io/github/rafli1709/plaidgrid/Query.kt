// SPDX-License-Identifier: MIT
// Query format v1: reading what a person asked for (every value checked, a wrong one left out and reported, never thrown) and
// writing it back in its normal form. The rules are pinned by spec/cases and shared with the server adapters.

package io.github.rafli1709.plaidgrid

internal const val PAGE_MAX: Int = 1000000

/** The values of one name, in order; null for a broken one: bad percent-encoding, bytes that are not UTF-8, or no text at all. */
private typealias Raw = List<String?>

private fun parseInput(text: String): Map<String, Raw> {
    val out = LinkedHashMap<String, MutableList<String?>>()
    for (piece in text.removePrefix("?").split('&')) {
        if (piece == "") continue
        val name = decodePart(piece.substringBefore('=')) ?: continue
        out.getOrPut(name) { ArrayList() }.add(decodePart(piece.substringAfter('=', "")))
    }
    return out
}

private fun plain(value: Any?): String? = when (value) {
    null -> ""
    is String -> value.takeIf { isWellFormed(it) && '\u0000' !in it }
    is Boolean -> value.toString()
    is Number -> numberText(value)
    else -> null
}

/** Reads a query text (`a=1&b=2`, a leading ? is allowed) against a definition. Names it does not know are ignored silently. */
public fun readQuery(spec: TableSpec, query: String): ReadQuery = read(spec, parseInput(query))

/** Reads a query given as names and values; a value may be a list. */
public fun readQuery(spec: TableSpec, query: Map<String, Any?>): ReadQuery =
    read(spec, query.mapValues { (_, v) -> if (v is Collection<*>) v.map { plain(it) } else listOf(plain(v)) })

/** A value that was read, or the default and what was wrong. */
internal class Part<T>(val value: T, val problem: Problem? = null)

private fun read(spec: TableSpec, params: Map<String, Raw>): ReadQuery {
    val problems = ArrayList<Problem>()
    fun <T> take(p: Part<T>): T = p.value.also { if (p.problem != null) problems.add(p.problem) }
    val search = if (spec.search == null) "" else take(readSearch(spec, params[spec.search.name].orEmpty()))
    val filters = LinkedHashMap<String, List<String>>()
    for (f in spec.filters) take(readFilter(spec, f, params[f.name].orEmpty()))?.let { filters[f.name] = it }
    val sort = take(readSort(spec, params["sort"].orEmpty()))
    val page = take(readPage(params["page"].orEmpty()))
    val perPage = take(readPerPage(spec, params["per_page"].orEmpty()))
    return ReadQuery(QueryState(search, filters, sort, page, perPage), problems)
}

internal fun readSearch(spec: TableSpec, values: Raw): Part<String> {
    val (name, max) = spec.search!!
    if (values.size > 1) return Part("", Problem(name, ProblemCode.BAD_VALUE, "given more than once"))
    if (values.isEmpty()) return Part("")
    val text = trimAscii(values[0] ?: return Part("", Problem(name, ProblemCode.BAD_VALUE, "not valid text")))
    if (charCount(text) > max) return Part("", Problem(name, ProblemCode.TOO_LONG, "longer than $max characters"))
    return Part(text)
}

/** Null when the filter is off. */
internal fun readFilter(spec: TableSpec, filter: Filter, values: Raw): Part<List<String>?> {
    val column = spec.column(filter.column)
    val longest = if (filter.op == Op.CONTAINS || filter.op == Op.STARTS) MATCH_MAX else TEXT_MAX
    fun fail(code: ProblemCode, reason: String) = Part<List<String>?>(null, Problem(filter.name, code, reason))
    if (values.any { it == null } && (filter.op == Op.IN || values.size == 1)) return fail(ProblemCode.BAD_VALUE, "not valid text")
    if (filter.op != Op.IN && values.size > 1) return fail(ProblemCode.BAD_VALUE, "given more than once")
    // One value is a comma list; a parameter given more than once has one item per value, never split.
    val pieces = if (filter.op == Op.IN && values.size == 1) values[0]!!.split(',') else values.map { it!! }
    val items = pieces.map { trimAscii(it) }.filter { it != "" }
    if (items.isEmpty()) return Part(null)
    if (items.size > LIST_MAX) return fail(ProblemCode.TOO_MANY, "more than $LIST_MAX values")
    val out = LinkedHashSet<String>()
    for (item in items) {
        val r = checkValue(item, column.kind, column.allowed, longest)
        if (r.value == null) return fail(r.code!!, r.reason)
        out.add(r.value)
    }
    return Part(out.toList())
}

/** Null for the default. */
private fun readSort(spec: TableSpec, values: Raw): Part<List<SortItem>?> {
    if (values.isEmpty()) return Part(null)
    val text = values.singleOrNull()?.let { trimAscii(it) }
    if (text == "") return Part(null)
    val sort = text?.let { parseSort(it, spec.columns, spec.maxSort) } ?: return Part(null, Problem("sort", ProblemCode.BAD_SORT, "not columns that can be sorted"))
    return Part(sort.takeIf { it != spec.defaultSort })
}

internal fun readPage(values: Raw): Part<Int> {
    if (values.isEmpty()) return Part(1)
    val text = values.singleOrNull()?.let { trimAscii(it) }
    if (text == "") return Part(1)
    val n = text?.takeIf { t -> t.length <= 7 && t.all { it in '0'..'9' } }?.toInt()
    return if (n != null && n in 1..PAGE_MAX) Part(n) else Part(1, Problem("page", ProblemCode.BAD_PAGE, "not a page number from 1 to 1000000"))
}

internal fun readPerPage(spec: TableSpec, values: Raw): Part<Int> {
    if (values.isEmpty()) return Part(spec.pageSize)
    val text = values.singleOrNull()?.let { trimAscii(it) }
    if (text == "") return Part(spec.pageSize)
    val n = text?.takeIf { t -> t.length <= 18 && t.all { it in '0'..'9' } }?.toLong()
    if (n == null || n == 0L) return Part(spec.pageSize, Problem("per_page", ProblemCode.BAD_PER_PAGE, "not a number of rows"))
    return if (n > spec.maxPageSize) Part(spec.maxPageSize, Problem("per_page", ProblemCode.PER_PAGE_CAPPED, "too big, using ${spec.maxPageSize}")) else Part(n.toInt())
}

/** Writes the state in its normal form: search, filters in definition order, sort, page, per_page; defaults left out. */
public fun writeQuery(spec: TableSpec, state: QueryState): String {
    val parts = ArrayList<String>()
    if (spec.search != null && state.search != "") parts.add(encodePart(spec.search.name) + "=" + encodePart(state.search))
    for (filter in spec.filters) {
        val value = state.filters[filter.name]
        if (value.isNullOrEmpty()) continue
        val name = encodePart(filter.name)
        if (filter.op == Op.IN && value.any { ',' in it }) {
            // Repeated, so no item is split; a single item gets a blank second parameter, which reading drops.
            for (v in if (value.size > 1) value else value + "") parts.add(name + "=" + encodePart(v))
        } else {
            parts.add(name + "=" + value.joinToString(",") { encodePart(it) })
        }
    }
    if (state.sort != null && state.sort != spec.defaultSort) parts.add("sort=" + sortText(state.sort))
    if (state.page != 1) parts.add("page=" + state.page)
    if (state.perPage != spec.pageSize) parts.add("per_page=" + state.perPage)
    return parts.joinToString("&")
}
