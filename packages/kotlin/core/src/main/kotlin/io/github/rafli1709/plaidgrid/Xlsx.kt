// SPDX-License-Identifier: MIT
// The columns shown as an Excel file, with no library: a few XML parts in a zip, the same ones as the web core writes. Numbers, dates
// and yes/no stay real numbers, dates and booleans. Text is always text, so nothing in a cell can run as a formula.

package io.github.rafli1709.plaidgrid

import java.io.ByteArrayOutputStream
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** The media type of the file that [Table.exportXlsx] gives, for saving or sending it. */
public const val XLSX_TYPE: String = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

private const val MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
private const val REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
private const val TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml."

/** The most characters a cell of Excel holds. */
private const val CELL_MAX = 32767

/** The whole file: a header line of titles, then one line per row of [rows], which hold the values of [columns] in their order. */
internal fun xlsxFile(columns: List<Column>, rows: List<List<Any?>>, locale: Locale, formatted: Boolean, sheet: String): ByteArray {
    // Excel refuses these signs and a name over 31 characters.
    val name = sheet.map { if (it in "\\/?*[]:" || it < ' ') ' ' else it }.joinToString("").take(31).trim().ifEmpty { "Data" }
    return zip(
        "[Content_Types].xml" to
            "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/>" +
            "<Override PartName=\"/xl/workbook.xml\" ContentType=\"${TYPE}sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"${TYPE}worksheet+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"${TYPE}styles+xml\"/></Types>",
        "_rels/.rels" to relationships("officeDocument" to "xl/workbook.xml"),
        "xl/workbook.xml" to "<workbook xmlns=\"$MAIN\" xmlns:r=\"$REL\"><sheets><sheet name=\"${buildString { escaped(name) }}\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>",
        "xl/_rels/workbook.xml.rels" to relationships("worksheet" to "worksheets/sheet1.xml", "styles" to "styles.xml"),
        "xl/styles.xml" to styles(),
        "xl/worksheets/sheet1.xml" to sheet(columns, rows, locale, formatted),
    )
}

private fun sheet(columns: List<Column>, rows: List<List<Any?>>, locale: Locale, formatted: Boolean): String {
    val formats = columns.map { formatter(it, locale) } // the text as on the screen, which also sizes the columns
    val widths = columns.map { it.title.length }.toIntArray()
    val data = StringBuilder("<row r=\"1\">")
    columns.forEachIndexed { i, c -> data.text("r=\"${letters(i)}1\" s=\"1\"", c.title) }
    data.append("</row>")
    rows.forEachIndexed { n, values ->
        data.append("<row r=\"").append(n + 2).append("\">")
        values.forEachIndexed { i, value ->
            if (!isEmpty(value)) {
                val at = "r=\"${letters(i)}${n + 2}\""
                val real = if (formatted) null else typed(at, columns[i], value)
                val written = if (real != null || formatted) formats[i](value) else rawText(columns[i], value)
                widths[i] = maxOf(widths[i], written.length)
                if (real != null) data.append(real) else data.text(at, written)
            }
        }
        data.append("</row>")
    }
    return buildString(data.length + 1000) {
        append("<worksheet xmlns=\"$MAIN\"><sheetViews><sheetView workbookViewId=\"0\"><pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/></sheetView></sheetViews>")
        // Excel takes neither of the two when it is empty.
        if (columns.isNotEmpty()) append(widths.withIndex().joinToString("", "<cols>", "</cols>") { (i, w) -> "<col min=\"${i + 1}\" max=\"${i + 1}\" width=\"${w.coerceIn(8, 60) + 2}\" customWidth=\"1\"/>" })
        append("<sheetData>").append(data).append("</sheetData>")
        if (columns.isNotEmpty()) append("<autoFilter ref=\"A1:${letters(columns.size - 1)}${rows.size + 1}\"/>")
        append("</worksheet>")
    }
}

private val MARCH_1900 = LocalDate.of(1900, 3, 1)
private val DAY_0 = LocalDate.of(1899, 12, 30).toEpochDay()

/** A real Excel value for the column's kind, or null when the value is better kept as text. */
private fun typed(at: String, column: Column, value: Any?): String? = when (column.kind) {
    // Excel holds 15 digits: a longer number stays text, so no digit changes.
    Kind.INT, Kind.DECIMAL -> numberText(value)?.takeIf { n -> n.removePrefix("-").replace(".", "").trimStart('0').length <= 15 }?.let { n ->
        val style = when (column.format) {
            Format.DECIMAL2 -> 3
            Format.PERCENT -> 4
            Format.IDR -> 5
            Format.NUMBER -> if (column.kind == Kind.INT) 2 else 0
            else -> 0
        }
        "<c $at s=\"$style\"><v>$n</v></c>"
    }
    // Excel counts days from the end of 1899, and is a day off before March 1900.
    Kind.DATE -> dateText(value)?.let { LocalDate.parse(it) }?.takeIf { it >= MARCH_1900 }?.let { "<c $at s=\"6\"><v>${it.toEpochDay() - DAY_0}</v></c>" }
    Kind.BOOL -> boolValue(value)?.let { "<c $at t=\"b\"><v>${if (it) 1 else 0}</v></c>" }
    Kind.TEXT -> null
}

private fun StringBuilder.text(at: String, value: String) {
    append("<c ").append(at).append(" t=\"inlineStr\"><is><t xml:space=\"preserve\">")
    escaped(value.take(CELL_MAX))
    append("</t></is></c>")
}

/** Text for XML: the signs escaped, and the characters XML cannot hold left out, half of a pair among them. */
private fun StringBuilder.escaped(value: String) {
    var i = 0
    while (i < value.length) {
        val c = value[i++]
        when {
            c == '&' -> append("&amp;")
            c == '<' -> append("&lt;")
            c == '>' -> append("&gt;")
            c == '"' -> append("&quot;")
            c.isHighSurrogate() -> if (i < value.length && value[i].isLowSurrogate()) append(c).append(value[i++])
            c.isLowSurrogate() || c >= '\ufffe' || (c < ' ' && c !in "\t\n\r") -> {}
            else -> append(c)
        }
    }
}

/** A, B, up to Z, then AA. */
private fun letters(index: Int): String = (if (index >= 26) letters(index / 26 - 1) else "") + ('A' + index % 26)

private fun relationships(vararg list: Pair<String, String>): String =
    list.withIndex().joinToString("", "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">", "</Relationships>") { (i, r) -> "<Relationship Id=\"rId${i + 1}\" Type=\"$REL/${r.first}\" Target=\"${r.second}\"/>" }

private fun styles(): String =
    "<styleSheet xmlns=\"$MAIN\"><numFmts count=\"1\"><numFmt numFmtId=\"164\" formatCode=\"&quot;Rp&quot; #,##0\"/></numFmts>" +
        "<fonts count=\"2\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"11\"/><name val=\"Calibri\"/></font></fonts>" +
        "<fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills>" +
        "<borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders>" +
        "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs><cellXfs count=\"7\">" +
        // 0 general, 1 header, then the number formats: whole, two decimals, percent, rupiah, date
        listOf(0, 0, 3, 4, 10, 164, 14).withIndex().joinToString("") { (i, id) ->
            "<xf numFmtId=\"$id\" fontId=\"${if (i == 1) 1 else 0}\" fillId=\"0\" borderId=\"0\" xfId=\"0\"" + (if (id != 0) " applyNumberFormat=\"1\"" else "") + (if (i == 1) " applyFont=\"1\"" else "") + "/>"
        } +
        "</cellXfs><cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>"

private fun zip(vararg files: Pair<String, String>): ByteArray {
    val out = ByteArrayOutputStream()
    // The same time in every file, so that the same rows give the same file. A zip holds it as on the clock on the wall, in any time zone.
    val time = LocalDate.of(2000, 1, 1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
    ZipOutputStream(out).use { zip ->
        for ((path, content) in files) {
            zip.putNextEntry(ZipEntry(path).also { it.time = time })
            zip.write(("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n" + content).toByteArray())
            zip.closeEntry()
        }
    }
    return out.toByteArray()
}
