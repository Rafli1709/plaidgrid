// SPDX-License-Identifier: MIT
// The Excel file: what its cells hold, and that they are the ones the web core writes (spec/xlsx).

package io.github.rafli1709.plaidgrid

import java.math.BigDecimal
import java.time.LocalDate
import java.util.Locale
import java.util.TimeZone
import java.util.zip.ZipInputStream
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlinx.coroutines.runBlocking

private const val SHEET = "xl/worksheets/sheet1.xml"

class XlsxTest {
    private fun unzip(file: ByteArray): Map<String, String> = ZipInputStream(file.inputStream()).use { zip ->
        generateSequence { zip.nextEntry }.associateTo(LinkedHashMap()) { it.name to zip.readBytes().decodeToString() }
    }

    private fun Table<*>.xlsx(rows: ExportRows = ExportRows.MATCHING, formatted: Boolean = false, sheet: String = "Data") = unzip(runBlocking { exportXlsx(rows, formatted, sheet) })

    private fun table(columns: String, vararg rows: Row, locale: Locale = Locale.US): Table<Row> =
        Table(defineTable("""{"v":1,"rowId":"id","columns":[{"id":"id","title":"Id","kind":"int"},$columns]}"""), LocalRows(rows.mapIndexed { i, row -> mapOf("id" to i + 1) + row }), locale)

    /** What stands in a cell, or null when it is left out. */
    private fun Map<String, String>.cell(at: String): String? = Regex("<c r=\"$at\"(.*?)</c>", RegexOption.DOT_MATCHES_ALL).find(getValue(SHEET))?.groupValues?.get(1)

    private fun text(value: String) = " t=\"inlineStr\"><is><t xml:space=\"preserve\">$value</t></is>"

    @Test fun theVisibleColumnsWithNumbersDatesAndYesOrNoAsSuchAndEverythingElseAsText() {
        val columns = """{"id":"name","title":"Name","kind":"text"},{"id":"age","title":"Age","kind":"int"},{"id":"price","title":"Price","kind":"decimal"},
            {"id":"due","title":"Due","kind":"date"},{"id":"done","title":"Done","kind":"bool"},{"id":"city","title":"City","kind":"text"}"""
        val t = table(
            columns, mapOf("name" to "=HYPERLINK(\"x\") <b>&", "age" to 30, "price" to "10.50", "due" to LocalDate.of(2026, 1, 5), "done" to false, "city" to "Solo"),
            mapOf("name" to "Budi", "age" to null, "price" to BigDecimal("-0.25"), "due" to "2026-01-06", "done" to true, "city" to "Solo"),
        )
        t.setColumnHidden("city", true)
        val files = t.xlsx(sheet = "a/b*c")
        assertEquals(listOf("[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", SHEET), files.keys.toList())
        assertTrue("<sheet name=\"a b c\"" in files.getValue("xl/workbook.xml"))
        val sheet = files.getValue(SHEET)
        assertFalse("City" in sheet || "<f>" in sheet, "no hidden column, no formula")
        assertEquals(" s=\"1\"" + text("Name"), files.cell("B1"))
        assertEquals(text("=HYPERLINK(&quot;x&quot;) &lt;b&gt;&amp;"), files.cell("B2"))
        assertEquals(" s=\"0\"><v>10.5</v>", files.cell("D2"))
        assertEquals(" s=\"0\"><v>-0.25</v>", files.cell("D3"))
        assertEquals(" s=\"6\"><v>46027</v>", files.cell("E2")) // 5 January 2026
        assertEquals(" t=\"b\"><v>0</v>", files.cell("F2"))
        assertEquals(null, files.cell("C3"))
        assertTrue("<autoFilter ref=\"A1:F3\"/>" in sheet)
        val formatted = t.xlsx(ExportRows.PAGE, formatted = true)
        assertEquals(text("Jan 5, 2026"), formatted.cell("E2"))
        assertFalse("<v>" in formatted.getValue(SHEET))
    }

    @Test fun theCellsAreTheOnesTheWebCoreWrites() {
        for ((name, definition) in listOf("people" to "tables/people.table.json", "formats" to "xlsx/formats.table.json")) {
            val t = Table(defineTable(Spec.text(definition)), LocalRows(Spec.rows), Locale.US)
            val own = t.xlsx().getValue(SHEET).replace(Regex("<cols>.*?</cols>"), "").replace("<row ", "\n<row ") + "\n"
            val web = Spec.text("xlsx/$name.sheet.xml")
            for ((want, got) in web.split("\n<row ").zip(own.split("\n<row "))) assertEquals(want, got, name)
            assertEquals(web, own, name)
        }
    }

    @Test fun whatExcelCannotHoldAsANumberOrADateStaysText() {
        val t = table(
            """{"id":"n","title":"N","kind":"decimal"},{"id":"d","title":"D","kind":"date"}""",
            mapOf("n" to "123456789012345", "d" to "1900-03-01"), mapOf("n" to "1234567890123456", "d" to "1900-02-28"),
            mapOf("n" to "-0.00123456789012345", "d" to "9999-12-31"), mapOf("n" to "about 5", "d" to "soon"),
        ).xlsx()
        assertEquals(listOf(" s=\"0\"><v>123456789012345</v>", text("1234567890123456"), " s=\"0\"><v>-0.00123456789012345</v>", text("about 5")), (2..5).map { t.cell("B$it") })
        assertEquals(listOf(" s=\"6\"><v>61</v>", text("1900-02-28"), " s=\"6\"><v>2958465</v>", text("soon")), (2..5).map { t.cell("C$it") })
    }

    @Test fun eachNumberFormatHasItsStyle() {
        fun style(kind: String, format: String) = table("""{"id":"n","title":"N","kind":"$kind","format":"$format"}""", mapOf("n" to 2)).xlsx().cell("B2")
        val want = mapOf("int plain" to 0, "int number" to 2, "decimal number" to 0, "decimal decimal2" to 3, "int percent" to 4, "decimal percent" to 4, "decimal idr" to 5)
        for ((column, style) in want) assertEquals(" s=\"$style\"><v>2</v>", column.split(" ").let { (kind, format) -> style(kind, format) }, column)
    }

    @Test fun textIsMadeFitForXmlAndForACell() {
        fun cell(value: String) = table("""{"id":"t","title":"T","kind":"text"}""", mapOf("t" to value)).xlsx().cell("B2")
        assertEquals(text("a\tb\nc&quot;d"), cell("a\tb\nc\"d"))
        assertEquals(text("ab😀c"), cell("a\u0000\u0008b\ud83d\ude00\ud83dc\ude00\ufffe\uffff"))
        assertEquals(text("x".repeat(32767)), cell("x".repeat(40000)))
    }

    @Test fun theSheetsNameIsOneThatExcelTakes() {
        fun name(sheet: String) = Regex("<sheet name=\"(.*?)\"").find(table("""{"id":"t","title":"T","kind":"text"}""").xlsx(sheet = sheet).getValue("xl/workbook.xml"))!!.groupValues[1]
        assertEquals("a b c d e f g h", name("a\\b/c?d*e[f]g:h"))
        assertEquals("x".repeat(31), name("x".repeat(40)))
        assertEquals("Data", name(" [?]\n "))
        assertEquals("R&amp;D", name("R&D"))
    }

    @Test fun columnsAfterZAreNamedWithTwoLettersAndNoColumnsGiveAFileToo() {
        val t = table((2..30).joinToString(",") { """{"id":"c$it","title":"$it","kind":"int"}""" }, (2..30).associate { "c$it" to it })
        val files = t.xlsx()
        assertEquals(listOf("26", "27", "30").map { " s=\"2\"><v>$it</v>" }, listOf("Z2", "AA2", "AD2").map { files.cell(it) })
        assertTrue("<autoFilter ref=\"A1:AD2\"/>" in files.getValue(SHEET))
        for (c in t.spec.columns) t.setColumnHidden(c.id, true)
        assertFalse(t.xlsx().getValue(SHEET).let { "<cols" in it || "<autoFilter" in it })
    }

    @Test fun theSameRowsGiveTheSameFileInEveryTimeZone() {
        val t = Table(Spec.people, LocalRows(Spec.rows), Locale.US)
        val before = TimeZone.getDefault()
        try {
            val files = listOf("UTC", "Asia/Makassar", "America/New_York").map {
                TimeZone.setDefault(TimeZone.getTimeZone(it))
                runBlocking { t.exportXlsx() }
            }
            for (file in files) assertContentEquals(files[0], file)
        } finally {
            TimeZone.setDefault(before)
        }
    }

    @Test fun theRowsAreReadOnTheTablesOwnThread() {
        val threads = HashSet<Thread>()
        val t = Table(Spec.people, LocalRows(Spec.rows), Locale.US) { row, column ->
            threads.add(Thread.currentThread())
            row[column]
        }
        assertEquals(41, t.xlsx().getValue(SHEET).split("<row ").size - 1)
        assertEquals(setOf(Thread.currentThread()), threads)
    }

    @Test fun rowsFromAServerAreAskedForPageByPage() = runBlocking {
        val asked = ArrayList<String>()
        val t = Table(Spec.people, RemoteRows(this) { query ->
            asked.add(query)
            val v = Table(Spec.people, LocalRows(Spec.rows), Locale.US, query).view()
            ServerAnswer(v.rows.map { it.row }, v.total, v.page, v.perPage)
        }, Locale.US, "team=dev&sort=id")
        t.settled()
        asked.clear()
        assertEquals(11, unzip(t.exportXlsx()).getValue(SHEET).split("<row ").size - 1) // the page shown: 10 rows and the header
        assertEquals(0, asked.size)
        t.clearFilters()
        t.settled()
        asked.clear()
        assertEquals(41, unzip(t.exportXlsx(ExportRows.MATCHING)).getValue(SHEET).split("<row ").size - 1)
        assertEquals(2, asked.size) // 25 rows at most in one answer
    }
}
