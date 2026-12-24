// SPDX-License-Identifier: MIT
// Checking one value for its kind, its normal form, and comparing numbers exactly (never as floats).

package io.github.rafli1709.plaidgrid

import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime

internal const val TEXT_MAX: Int = 200
internal const val MATCH_MAX: Int = 100
internal const val LIST_MAX: Int = 50

private val INT = Regex("-?[0-9]{1,18}")
private val DECIMAL = Regex("-?[0-9]{1,18}(\\.[0-9]{1,6})?")
private val DATE = Regex("([0-9]{4})-([0-9]{2})-([0-9]{2})")
private val PLAIN_NUMBER = Regex("-?[0-9]+(\\.[0-9]+)?")
private val YES = setOf("1", "true", "yes", "on")
private val NO = setOf("0", "false", "no", "off")

/** A value in its normal form, or what is wrong with it. */
internal class Checked(val value: String?, val code: ProblemCode? = null, val reason: String = "")

/** Checks a trimmed, non-blank value: `030` is `30`, `2.50` is `2.5`, `YES` is `true`. */
internal fun checkValue(text: String, kind: Kind, allowed: List<String>?, longest: Int): Checked = when (kind) {
    Kind.TEXT -> when {
        charCount(text) > longest -> Checked(null, ProblemCode.TOO_LONG, "longer than $longest characters")
        allowed != null && text !in allowed -> Checked(null, ProblemCode.NOT_ALLOWED, "not one of the allowed values")
        else -> Checked(text)
    }
    Kind.INT -> if (INT.matches(text)) Checked(normalDecimal(text)) else Checked(null, ProblemCode.BAD_VALUE, "not a whole number")
    Kind.DECIMAL -> if (DECIMAL.matches(text)) Checked(normalDecimal(text)) else Checked(null, ProblemCode.BAD_VALUE, "not a number like 12.50")
    Kind.DATE -> if (isDate(text)) Checked(text) else Checked(null, ProblemCode.BAD_VALUE, "not a date like 2026-11-17")
    Kind.BOOL -> (if (text.all { it <= '\u007f' }) readBool(text) else null)?.let { Checked(it.toString()) } ?: Checked(null, ProblemCode.BAD_VALUE, "not true or false")
}

internal fun normalDecimal(text: String): String {
    val body = text.removePrefix("-")
    val whole = body.substringBefore('.').trimStart('0').ifEmpty { "0" }
    val fraction = body.substringAfter('.', "").trimEnd('0')
    val out = if (fraction == "") whole else "$whole.$fraction"
    return if (body != text && out != "0") "-$out" else out
}

internal fun isDate(text: String): Boolean {
    val (y, m, d) = DATE.matchEntire(text)?.destructured ?: return false
    return y.toInt() >= 1 && m.toInt() in 1..12 && d.toInt() in 1..LocalDate.of(y.toInt(), m.toInt(), 1).lengthOfMonth()
}

private fun readBool(text: String): Boolean? = text.lowercase().let { if (it in YES) true else if (it in NO) false else null }

/** A row's value as an exact decimal text in normal form, or null when it is empty or not a number. */
internal fun numberText(value: Any?): String? = when (value) {
    is Double -> if (value.isNaN() || value.isInfinite()) null else normalDecimal(BigDecimal(value.toString()).toPlainString())
    is Float -> if (value.isNaN() || value.isInfinite()) null else normalDecimal(BigDecimal(value.toString()).toPlainString())
    is BigDecimal -> normalDecimal(value.toPlainString())
    is Number -> normalDecimal(value.toString())
    is String -> value.trim().takeIf { PLAIN_NUMBER.matches(it) }?.let { normalDecimal(it) }
    else -> null
}

/** Compares two numbers as text exactly: -1, 0 or 1. */
public fun compareDecimal(a: String, b: String): Int = BigDecimal(a).compareTo(BigDecimal(b))

/** A row's date value as YYYY-MM-DD, or null. */
internal fun dateText(value: Any?): String? = when (value) {
    is String -> value.trim().take(10).takeIf { isDate(it) }
    is LocalDate -> value.toString().takeIf { isDate(it) }
    is LocalDateTime -> dateText(value.toLocalDate())
    else -> null
}

/** A row's yes/no value, or null. */
internal fun boolValue(value: Any?): Boolean? = when (value) {
    is Boolean -> value
    is Number -> if (value.toDouble() == 1.0) true else if (value.toDouble() == 0.0) false else null
    is String -> readBool(value.trim())
    else -> null
}
