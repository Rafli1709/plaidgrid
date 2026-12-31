// SPDX-License-Identifier: MIT
// What the editor shows for a value and what it gives back to the core. Numbers are shown and read the way the table's locale
// writes them, and a percent column is typed as a percent (12.5 for 0.125).

package io.github.rafli1709.plaidgrid.compose

import io.github.rafli1709.plaidgrid.Column
import io.github.rafli1709.plaidgrid.Format
import io.github.rafli1709.plaidgrid.Kind
import io.github.rafli1709.plaidgrid.rawText
import java.text.DecimalFormatSymbols
import java.util.Locale

internal class NumberMarks(val decimal: Char, val group: Char)

internal fun numberMarks(locale: Locale): NumberMarks {
    val symbols = DecimalFormatSymbols.getInstance(locale)
    // A sign a keyboard does not have, such as the Arabic decimal point, is left as the plain point.
    val decimal = if (symbols.decimalSeparator == ',') ',' else '.'
    val group = symbols.groupingSeparator
    return NumberMarks(decimal, if (group != decimal) group else if (decimal == ',') '.' else ',')
}

private val PLAIN = Regex("-?[0-9]+(\\.[0-9]+)?")
private val Column.isNumber: Boolean get() = kind == Kind.INT || kind == Kind.DECIMAL

/** The text the editor starts with. */
internal fun inputText(column: Column, value: Any?, marks: NumberMarks): String {
    val text = rawText(column, value)
    if (!column.isNumber || !PLAIN.matches(text)) return text
    return (if (column.format == Format.PERCENT) shift(text, 2) else text).replace('.', marks.decimal)
}

/** What was typed, as the text the core checks; null when it is a number the locale does not write that way. */
internal fun typedText(column: Column, typed: String, marks: NumberMarks): String? {
    if (!column.isNumber) return typed
    var text = typed.filterNot { it.isWhitespace() }.replace('\u2212', '-')
    if (marks.group == '\u2019') text = text.replace('\'', '\u2019') // Swiss numbers, typed on a plain keyboard
    if (text == "") return ""
    val group = if (marks.group.isWhitespace()) "\\x00" else Regex.escape(marks.group.toString()) // spaces are gone already
    val decimal = Regex.escape(marks.decimal.toString())
    // Groups are read only when they stand where a group can: "1,250" in English is 1250, "12,5" is not a number.
    if (Regex("-?[0-9]{1,3}($group[0-9]{2,3})*$group[0-9]{3}($decimal[0-9]*)?").matches(text)) text = text.replace(marks.group.toString(), "")
    else if (!Regex("-?[0-9]+($decimal[0-9]*)?").matches(text)) return null
    text = text.replace(marks.decimal, '.').removeSuffix(".")
    return if (column.format == Format.PERCENT) shift(text, -2) else text
}

/** An example of what to type, for the message about a wrong number. */
internal fun example(column: Column, marks: NumberMarks): String = when (column.kind) {
    Kind.INT -> "1250"
    Kind.DECIMAL -> "12${marks.decimal}5"
    else -> ""
}

/** Moves the decimal point of a plain number: shift("0.125", 2) is "12.5", shift("5", -2) is "0.05". No digit is lost. */
private fun shift(text: String, places: Int): String {
    val body = text.removePrefix("-")
    val point = body.substringBefore('.').length + places
    val digits = body.replace(".", "").padEnd(maxOf(point, 0), '0').let { if (point <= 0) "0".repeat(1 - point) + it else it }
    val at = maxOf(point, 1)
    val whole = digits.take(at).trimStart('0').ifEmpty { "0" }
    val fraction = digits.drop(at).trimEnd('0')
    val out = if (fraction == "") whole else "$whole.$fraction"
    return if (body != text && out != "0") "-$out" else out
}
