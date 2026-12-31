// SPDX-License-Identifier: MIT
// What the editor shows for a value and what it makes of what was typed, in the way each locale writes numbers.

package io.github.rafli1709.plaidgrid.compose

import io.github.rafli1709.plaidgrid.Column
import io.github.rafli1709.plaidgrid.Format
import io.github.rafli1709.plaidgrid.Kind
import java.util.Locale
import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.junit.Test

class TypedTest {
    private val price = Column("price", "Price", Kind.DECIMAL)
    private val rate = Column("rate", "Rate", Kind.DECIMAL, format = Format.PERCENT)
    private val name = Column("name", "Name", Kind.TEXT)
    private val us = numberMarks(Locale.US)
    private val id = numberMarks(Locale.forLanguageTag("id-ID"))

    @Test fun aNumberIsShownWithTheLocalesDecimalSign() {
        assertEquals("1250.50", inputText(price, "1250.50", us))
        assertEquals("1250,5", inputText(price, 1250.5, id))
        assertEquals("-3", inputText(price, -3L, id))
        assertEquals("12,5", inputText(rate, "0.125", id))
        assertEquals("", inputText(price, null, id))
        assertEquals("1.5 m", inputText(name, "1.5 m", id), "a text stays as it is")
        assertEquals("about 5", inputText(price, "about 5", id), "and so does what is no number")
    }

    @Test fun groupsAreReadOnlyWhereAGroupCanStand() {
        fun typed(text: String, marks: NumberMarks) = typedText(price, text, marks)
        assertEquals("1250", typed("1,250", us))
        assertEquals("1234567.5", typed("1,234,567.5", us))
        assertNull(typed("12,5", us))
        assertEquals("12.5", typed("12,5", id))
        assertEquals("1250000.75", typed(" 1.250.000,75 ", id))
        assertNull(typed("12.5", id))
        assertNull(typed("abc", us))
        assertEquals("-5", typed("\u22125", us), "a real minus sign")
        assertEquals("5", typed("5.", us))
        assertEquals("", typed("  ", us))
        assertEquals("1250.5", typed("1 250,5", numberMarks(Locale.FRANCE)))
        assertEquals("1250.5", typed("1'250.5", numberMarks(Locale.forLanguageTag("de-CH"))))
        assertEquals(" as typed ", typedText(name, " as typed ", us))
    }

    @Test fun aPercentIsTypedAsAPercentAndNoDigitIsLost() {
        assertEquals("0.0725", typedText(rate, "7,25", id))
        assertEquals("0.05", typedText(rate, "5", us))
        assertEquals("-0.005", typedText(rate, "-0.5", us))
        assertEquals("0", typedText(rate, "-0", us))
        assertEquals("1234567890123456.78", typedText(rate, "123456789012345678", us))
    }

    @Test fun theExampleInAMessageIsWrittenTheSameWay() {
        assertEquals(listOf("12.5", "12,5", "1250", ""), listOf(example(price, us), example(price, id), example(Column("n", "N", Kind.INT), id), example(name, id)))
    }
}
