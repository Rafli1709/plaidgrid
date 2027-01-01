// SPDX-License-Identifier: MIT
// Runs every shared case of spec/cases against the core, with the 40 invented rows in memory, on a JVM and on Android. Cases
// listed in cases.skip.json are skipped with their reason; an entry for a case that passes, or that does not exist, fails.

package io.github.rafli1709.plaidgrid

import java.io.File
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlinx.coroutines.runBlocking

internal typealias Row = Map<String, Any?>

/** The spec folder is on the class path, so the same code finds it on a computer and on a phone. */
@Suppress("UNCHECKED_CAST")
internal object Spec {
    fun text(path: String): String = requireNotNull(Spec::class.java.classLoader!!.getResource(path)) { "no $path" }.readText()
    fun json(path: String): Any? = Json.parse(text(path))
    val people: TableSpec by lazy { defineTable(text("tables/people.table.json")) }
    val rows: List<Row> by lazy { json("data/people.json") as List<Row> }
}

internal val FILES = listOf("csv", "edit", "filter", "paging", "read", "roundtrip", "search", "selection", "sort")

@Suppress("UNCHECKED_CAST")
class CasesTest {
    private val skips = (Spec.json("cases.skip.json") as List<Row>).associate { it["id"] as String to it["reason"] as String }

    private fun table(query: String) = Table(Spec.people, LocalRows(Spec.rows), Locale.ENGLISH, query)

    /** An edit case has a body in place of a query. It is read as JSON text and, where it is an object, as the map a JSON library makes of it. */
    private fun edit(c: Row) {
        val body = c["body"]
        val read = listOf(readEdit(Spec.people, body as? String ?: Json.write(body))) + listOfNotNull((body as? Row)?.let { readEdit(Spec.people, it) })
        for (r in read) {
            val got = mapOf("id" to r.id, "changes" to r.changes, "problems" to r.problems.map { mapOf("column" to it.column, "code" to it.code.wire) })
            assertEquals(Json.write(c["expect"]), Json.write(got)) // as text, because the order of the columns counts too
        }
    }

    private suspend fun run(c: Row) {
        if ("body" in c) return edit(c)
        val t = table(c["query"] as String)
        var csv: String? = null
        for (step in (c["steps"] as? List<List<Any?>>).orEmpty()) {
            val a = step.getOrNull(1)
            when (val call = step[0]) {
                "setSearch" -> t.setSearch(a as String)
                "setFilter" -> t.setFilter(a as String, step[2])
                "sortBy" -> t.sortBy(a as String)
                "goToPage" -> t.goToPage((a as Long).toInt())
                "select" -> t.select(a as List<String>)
                "unselect" -> t.unselect(a as List<String>)
                "selectPage" -> t.selectPage()
                "selectAllMatching" -> t.selectAllMatching()
                "clearSelection" -> t.clearSelection()
                "setColumnHidden" -> t.setColumnHidden(a as String, step[2] as Boolean)
                "moveColumn" -> t.moveColumn(a as String, (step[2] as Long).toInt())
                "exportCsv" -> (a as Row).let { o ->
                    csv = t.exportCsv(ExportRows.valueOf((o["rows"] as String).uppercase()), o["formatted"] == true, o["bom"] == true)
                }
                else -> fail("a step this runner does not know: $call")
            }
        }
        val v = t.view()
        val got = mapOf(
            "ids" to v.rows.map { it.id },
            "total" to v.total, "page" to v.page, "perPage" to v.perPage, "pages" to v.pages, "from" to v.from, "to" to v.to, "window" to v.window.map { it ?: "…" },
            "ignored" to v.problems.map { mapOf("param" to it.param, "code" to it.code.wire) },
            "query" to t.toQuery(),
            "selection" to mapOf(
                "count" to v.selection.count, "page" to v.selection.page.name.lowercase(), "allMatching" to v.selection.allMatching,
                "selectedOnPage" to v.rows.filter { it.selected }.map { it.id.toLong() },
            ),
            "csv" to csv,
        )
        for ((key, want) in c["expect"] as Row) {
            assertTrue(key in got, "this runner does not check $key")
            assertEquals(plain(if (key == "ids") (want as List<*>).map { it.toString() } else want), plain(got[key]), key)
        }
        // Reading the written query again, or restoring the saved state, gives the same query: the normal form is stable.
        assertEquals(t.toQuery(), table(t.toQuery()).toQuery(), "the normal form reads back the same")
        assertEquals(t.toQuery(), table("").also { it.restore(t.save()) }.toQuery(), "the saved state gives the same query")
    }

    /** Whole numbers compare the same whether they came from JSON or from the table. */
    private fun plain(v: Any?): Any? = Json.parse(Json.write(v))

    private fun file(name: String) {
        val cases = (Spec.json("cases/$name.json") as Row)["cases"] as List<Row>
        assertTrue(cases.isNotEmpty())
        val wrong = ArrayList<String>()
        for (c in cases) {
            val id = c["id"] as String
            val problem = runCatching { runBlocking { run(c) } }.exceptionOrNull()
            val skip = skips[id]
            if (skip == null && problem != null) wrong.add("$id: $problem")
            if (skip != null && problem == null) wrong.add("$id is skipped as \"$skip\" but it passes: remove it from cases.skip.json")
        }
        println("$name: ${cases.size - wrong.size} of ${cases.size}")
        if (wrong.isNotEmpty()) fail("${wrong.size} of ${cases.size} cases in $name.json fail:\n  " + wrong.take(12).joinToString("\n  "))
    }

    @Test fun csv() = file("csv")
    @Test fun edit() = file("edit")
    @Test fun filter() = file("filter")
    @Test fun paging() = file("paging")
    @Test fun read() = file("read")
    @Test fun roundtrip() = file("roundtrip")
    @Test fun search() = file("search")
    @Test fun selection() = file("selection")
    @Test fun sort() = file("sort")

    @Test fun everyFileIsRunAndEverySkipExists() {
        // On a phone the folder is inside the test app and cannot be listed; the JVM run has already compared it.
        val folder = CasesTest::class.java.classLoader!!.getResource("cases/csv.json")!!
        if (folder.protocol == "file") assertEquals(File(folder.toURI()).parentFile!!.list()!!.map { it.removeSuffix(".json") }.sorted(), FILES)
        val ids = FILES.flatMap { f -> ((Spec.json("cases/$f.json") as Row)["cases"] as List<Row>).map { it["id"] as String } }
        assertTrue(ids.size >= 150, "${ids.size} cases")
        for ((id, reason) in skips) assertTrue(id in ids && reason != "", "the skip of $id")
    }
}
