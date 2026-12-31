// SPDX-License-Identifier: MIT
// Editing: what a changed value may be, by the same rules in the browser, the server adapters and here. The rules are pinned by
// spec/cases/edit.json. Table.edit() saves and shows a change.

package io.github.rafli1709.plaidgrid

import java.math.BigDecimal
import java.math.BigInteger
import java.time.LocalDate
import java.time.LocalDateTime

/** The most characters an edited text may hold. */
public const val EDIT_TEXT_MAX: Int = 10000

private val ID = Regex("-?[0-9]{1,18}")

/** One new value after checking: [value] is its normal form, null when it empties the cell; [code] says what is wrong, if anything. */
public class CheckedEdit internal constructor(public val value: String?, public val code: EditCode? = null, public val reason: String = "")

/** Checks one new value for a column. It takes a text, or a value of the column's kind: a number, a boolean, a LocalDate. */
public fun checkEdit(column: Column, input: Any?): CheckedEdit {
    val kind = column.kind
    val text = when {
        input == null -> ""
        input is String -> if (isText(input)) trimAscii(input) else return CheckedEdit(null, EditCode.BAD_VALUE, "not valid text")
        kind == Kind.BOOL && input is Boolean -> input.toString()
        // 41.0 is a whole number in JSON; a Double too big to be exact is not.
        kind == Kind.INT && (input is Double || input is Float) -> wholeOf(input)?.toString()
        (kind == Kind.INT || kind == Kind.DECIMAL) && input is Number -> numberText(input)
        kind == Kind.DATE -> dateText(input)
        else -> null
    } ?: return CheckedEdit(null, EditCode.BAD_VALUE, "not a $kind value")
    if (text == "") return if (column.required) CheckedEdit(null, EditCode.REQUIRED, "cannot be empty") else CheckedEdit(null)
    val r = checkValue(text, kind, column.allowed, EDIT_TEXT_MAX)
    return CheckedEdit(r.value, r.code?.let { code -> EditCode.entries.first { it.wire == code.wire } }, r.reason)
}

/**
 * Reads a change sent to a server as JSON text: { "id", "changes": { column: value } }. Only editable columns are taken and every value is
 * checked; a wrong one is reported, never thrown. Use it only when [EditRequest.problems] is empty.
 */
public fun readEdit(spec: TableSpec, json: String): EditRequest {
    val body = try {
        Json.parse(json)
    } catch (_: IllegalArgumentException) {
        null
    }
    return readBody(spec, body as? Map<*, *>)
}

/** Reads a change sent to a server, given as maps, texts and numbers, as any JSON library reads it. */
public fun readEdit(spec: TableSpec, body: Map<String, Any?>): EditRequest = readBody(spec, body)

private fun readBody(spec: TableSpec, body: Map<*, *>?): EditRequest {
    val changes = body?.get("changes") as? Map<*, *>
    if (changes.isNullOrEmpty()) return EditRequest("", emptyMap(), listOf(EditProblem("", EditCode.BAD_VALUE, "not { id, changes: { column: value } }")))
    // JSON holds a whole number exactly only up to 2^53 - 1: a bigger one may have lost digits on its way, so it is refused, as NaN is.
    return checkChanges(spec, body["id"], changes) { column, value -> if (column.kind == Kind.INT && value is Number) wholeOf(value) ?: Double.NaN else value }
}

/** Checks the row id and every value. [take] gives a value as it is to be checked. */
internal fun checkChanges(spec: TableSpec, id: Any?, changes: Map<*, *>, take: (Column, Any?) -> Any? = { _, value -> value }): EditRequest {
    val problems = ArrayList<EditProblem>()
    val out = LinkedHashMap<String, String?>()
    val row = rowIdText(spec, id)
    if (row == null) problems.add(EditProblem(spec.rowId, EditCode.BAD_VALUE, "not a row id"))
    // The columns in the definition's order, then the names it does not know.
    for (column in spec.columns) {
        if (column.id !in changes) continue
        val r = if (column.editable) checkEdit(column, take(column, changes[column.id])) else CheckedEdit(null, EditCode.NOT_EDITABLE, NOT_EDITABLE)
        if (r.code != null) problems.add(EditProblem(column.id, r.code, r.reason)) else out[column.id] = r.value
    }
    for (name in changes.keys) if (spec.columns.none { it.id == name }) problems.add(EditProblem(name.toString(), EditCode.NOT_EDITABLE, NOT_EDITABLE))
    return EditRequest(row.orEmpty(), out, problems)
}

private const val NOT_EDITABLE = "not a column that can be edited"

/** The id of the row to change: a whole number for an int row id (its normal form), else the text exactly as it is. */
private fun rowIdText(spec: TableSpec, value: Any?): String? {
    if (spec.column(spec.rowId).kind == Kind.INT) {
        val text = if (value is String) trimAscii(value) else wholeOf(value)?.toString().orEmpty()
        return if (ID.matches(text)) normalDecimal(text) else null
    }
    return (value as? String)?.takeIf { it != "" && isText(it) && charCount(it) <= TEXT_MAX }
}

/** Text that any server can store: no lone surrogate and no NUL. */
private fun isText(text: String): Boolean = isWellFormed(text) && '\u0000' !in text

/** Whether a new value in its normal form is what the row holds already. */
internal fun sameValue(kind: Kind, before: Any?, value: String?): Boolean {
    if (value == null || isEmpty(before)) return value == null && isEmpty(before)
    return value == when (kind) {
        Kind.INT, Kind.DECIMAL -> numberText(before)
        Kind.DATE -> dateText(before)
        Kind.BOOL -> boolValue(before)?.toString()
        Kind.TEXT -> before.toString()
    }
}

/**
 * A normal form as the value to hold, in the type of [like], a value the rows used: a number stays a number while no digit is lost.
 * Without one it is what JSON would hold: a Long, a Double, true or false, a text.
 */
internal fun typedValue(kind: Kind, value: String?, like: Any?): Any? = when {
    value == null -> null
    kind == Kind.BOOL -> if (like is Number) sameNumber(if (value == "true") "1" else "0", like) ?: (value == "true") else value == "true"
    kind == Kind.DATE -> when (like) {
        is LocalDate -> LocalDate.parse(value)
        is LocalDateTime -> LocalDate.parse(value).atTime(like.toLocalTime())
        else -> value
    }
    kind == Kind.TEXT || like is String -> value
    else -> sameNumber(value, like) ?: value.toLongOrNull() ?: exactDouble(value) ?: value
}

/** A number in the type of [like], or null when that type would lose a digit of it. */
private fun sameNumber(value: String, like: Any?): Number? = when (like) {
    is Long -> value.toLongOrNull()
    is Int -> value.toIntOrNull()
    is Short -> value.toShortOrNull()
    is Byte -> value.toByteOrNull()
    is Double -> exactDouble(value)
    is Float -> value.toFloat().takeIf { numberText(it) == value }
    is BigDecimal -> BigDecimal(value)
    is BigInteger -> value.toBigIntegerOrNull()
    else -> null
}

private fun exactDouble(value: String): Double? = value.toDouble().takeIf { numberText(it) == value }
