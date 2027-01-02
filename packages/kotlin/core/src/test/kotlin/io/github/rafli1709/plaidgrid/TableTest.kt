// SPDX-License-Identifier: MIT
// The table with rows in memory, and the definition checks.

package io.github.rafli1709.plaidgrid

import java.math.BigDecimal
import java.time.LocalDate
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.runBlocking

@Suppress("UNCHECKED_CAST")
class TableTest {
    private fun make(query: String = "", locale: Locale = Locale.ENGLISH, paging: PagingMode = PagingMode.PAGES, limit: Int = 20000) =
        Table(Spec.people, LocalRows(Spec.rows), locale, query, paging, memoryLimit = limit)

    private fun Table<Row>.ids() = view().rows.map { it.id }
    private fun Table<Row>.codes() = view().problems.map { it.param to it.code.wire }

    @Test fun sortByGoesUpThenDownThenBackToTheDefault() {
        val t = make()
        t.sortBy("age")
        assertEquals("sort=age", t.toQuery())
        t.sortBy("age")
        assertEquals("sort=-age", t.toQuery())
        t.sortBy("age")
        assertEquals("", t.toQuery())
        // the default column starts at ascending too, so it never seems stuck
        t.sortBy("joined")
        assertEquals("sort=joined", t.toQuery())
        t.sortBy("joined")
        assertEquals("", t.toQuery())
    }

    @Test fun sortByWithAddKeepsEarlierColumnsUpToThree() {
        val t = make()
        val want = listOf("team" to "-joined,team", "age" to "-joined,team,age", "score" to "-joined,team,age", "team" to "-joined,-team,age", "team" to "-joined,age")
        for ((column, query) in want) {
            t.sortBy(column, add = true)
            assertEquals("sort=$query", t.toQuery())
        }
        val h = t.view().headers.first { it.id == "age" }
        assertEquals(false to 2, h.desc to h.sortIndex)
        t.setSort(listOf(SortItem("name", true)))
        assertEquals("sort=-name", t.toQuery())
        t.setSort(emptyList())
        assertEquals("", t.toQuery())
        assertFailsWith<IllegalArgumentException> { t.setSort(listOf(SortItem("note"))) }
    }

    @Test fun sortByRefusesAColumnThatDoesNotSort() {
        assertFailsWith<IllegalArgumentException> { make().sortBy("note") }
        assertFailsWith<IllegalArgumentException> { make().sortBy("nope") }
    }

    @Test fun aNewSearchFilterOrSortGoesBackToPage1() {
        val t = make("sort=id&page=3")
        t.setFilter("team", "dev")
        assertEquals(1, t.view().page)
        t.goToPage(2)
        t.setSearch("a")
        assertEquals(1, t.view().page)
        t.goToPage(2)
        t.sortBy("age")
        assertEquals(1, t.view().page)
        t.goToPage(2)
        t.setColumnHidden("email", true)
        assertEquals(2, t.view().page)
    }

    @Test fun aWrongValueIsReportedAndAGoodOneClearsTheReport() {
        val t = make()
        t.setFilter("team", "marketing")
        assertEquals(listOf("team" to "not_allowed"), t.codes())
        assertNull(t.view().filters["team"])
        t.setFilter("team", "dev")
        assertEquals(emptyList(), t.codes())
        t.goToPage(0)
        t.setPageSize(1000)
        assertEquals(listOf("bad_page", "per_page_capped"), t.view().problems.map { it.code.wire })
        assertEquals(25, t.view().perPage)
        t.setPageSize(-5)
        assertEquals("bad_per_page", t.view().problems.last().code.wire)
        t.setSearch("x".repeat(101))
        assertEquals("too_long", t.view().problems.last().code.wire)
        assertFailsWith<IllegalArgumentException> { t.setFilter("nope", "x") }
    }

    @Test fun setFilterTakesListsNumbersAndBooleans() {
        val t = make("sort=id")
        t.setFilter("city", listOf("Washington, D.C."))
        assertEquals(listOf("20"), t.ids())
        assertEquals("city=Washington%2C%20D.C.&city=&sort=id", t.toQuery())
        assertEquals(t.toQuery(), make().also { it.restore(t.save()) }.toQuery())
        t.setFilter("city", listOf("Solo", "Washington, D.C."))
        assertEquals(listOf("14", "20", "38"), t.ids())
        t.setFilter("city", null)
        t.setFilter("age", 29)
        t.setFilter("remote", false)
        assertEquals(Spec.rows.filter { it["age"] == 29L && it["remote"] == false }.map { it["id"].toString() }, t.ids())
        t.clearFilters()
        assertEquals("sort=id", t.toQuery())
    }

    @Test fun aSavedStateCarriesTheQueryThePagingAndTheColumns() {
        val t = make("q=a&status=active,away&sort=-age&page=2&per_page=5")
        t.setColumnHidden("email", true)
        t.moveColumn("note", 1)
        t.setColumnWidth("name", 180.0)
        t.setPagingMode(PagingMode.MORE)
        val u = make()
        u.restore(t.save())
        assertEquals(t.toQuery(), u.toQuery())
        assertEquals(t.save(), u.save())
        assertEquals(listOf("id", "note", "name"), u.view().headers.take(3).map { it.id })
        assertTrue(u.view().headers.none { it.id == "email" } && u.isColumnHidden("email") && "email" in u.columnOrder)
        assertEquals(180.0, u.view().headers.first { it.id == "name" }.width)
        // The web table writes and reads the same JSON.
        val web = Json.parse(t.save()) as Row
        assertEquals(listOf("v", "search", "filters", "sort", "page", "perPage", "paging", "columns"), web.keys.toList())
        assertEquals("more", web["paging"])
        assertEquals(mapOf("status" to listOf("active", "away")), web["filters"])
    }

    @Test fun aSavedStateIsCheckedLikeAQuery() {
        val t = make()
        t.restore("""{"v":1,"search":"","filters":{"team":"marketing","min_age":"x"},"sort":"nope","page":-1,"perPage":5,"paging":"pages","columns":{"order":["zzz","name"],"hidden":["zzz"],"widths":{"zzz":5,"name":-1}}}""")
        assertEquals(listOf("team", "min_age", "sort", "page"), t.view().problems.map { it.param })
        assertEquals("name" to null, t.view().headers[0].let { it.id to it.width })
        t.restore("[]")
        assertEquals("", t.toQuery())
    }

    private fun Table<*>.headers() = view().headers.map { h -> h.id + (h.pin?.let { ".$it" } ?: "") }

    @Test fun pinnedColumnsComeFirstAndLastKeepTheirOrderAndArePartOfTheSavedState() {
        val t = make()
        val ids = Spec.people.columns.map { it.id }
        t.setColumnPinned("age", Pin.START)
        t.setColumnPinned("name", Pin.END)
        t.setColumnPinned("status", Pin.START)
        // Each group in the order of the columns, not in that of the pinning.
        val pinned = listOf("status.start", "age.start") + (ids - setOf("status", "age", "name")) + "name.end"
        assertEquals(pinned, t.headers())
        assertEquals(t.view().headers.map { it.id }, t.view().rows[0].cells.map { it.id })
        assertEquals(t.view().headers.map { it.title }, runBlocking { t.exportCsv() }.lines()[0].split(","))
        assertEquals(ids, t.columnOrder)
        assertEquals(listOf(Pin.START, Pin.END, null), listOf("age", "name", "id").map { t.columnPin(it) })
        val saved = t.save()
        assertEquals(mapOf("age" to "start", "name" to "end", "status" to "start"), ((Json.parse(saved) as Row)["columns"] as Row)["pinned"])
        for (id in listOf("status", "name", "age")) t.setColumnPinned(id, null)
        assertEquals(ids, t.headers())
        t.restore(saved)
        assertEquals(pinned, t.headers())
        t.moveColumn("age", 0)
        assertEquals(listOf("age.start", "status.start"), t.headers().take(2))
        assertFailsWith<IllegalArgumentException> { t.setColumnPinned("nope", Pin.START) }
        assertFailsWith<IllegalArgumentException> { t.columnPin("nope") }
    }

    @Test fun aDefinitionPinsAndAPinnedColumnCanBeHiddenAndShownAgain() {
        val spec = defineTable(base().apply { (this["columns"] as List<MutableMap<String, Any?>>)[3]["pin"] = "start" })
        val t = Table(spec, LocalRows(listOf(mapOf("id" to 1L, "name" to "Ann"))))
        assertEquals(listOf("due.start", "id", "name", "status"), t.headers())
        t.setColumnHidden("due", true)
        assertEquals(listOf("id", "name", "status"), t.headers())
        assertEquals(Pin.START, t.columnPin("due"))
        t.setColumnHidden("due", false)
        assertEquals("due.start", t.headers()[0])
        t.setColumnPinned("due", null) // what people chose wins over the definition
        assertEquals(listOf("id", "name", "status", "due"), t.headers())
    }

    @Test fun aSavedStateWithoutPinsLeavesThemAndOneWithPinsReplacesThem() {
        val t = make()
        val old = """{"v":1,"search":"","filters":{},"sort":"","page":1,"perPage":10,"paging":"pages","columns":{"order":["id","name"],"hidden":[],"widths":{}"""
        t.setColumnPinned("age", Pin.END)
        t.restore("$old}}") // as an app saved it before there were pins
        assertEquals(Pin.END, t.columnPin("age"))
        t.restore("""$old,"pinned":{"name":"start","team":"left","email":1,"zzz":"start"}}}""")
        assertEquals(listOf("name"), Spec.people.columns.map { it.id }.filter { t.columnPin(it) != null })
        assertEquals("name.start", t.headers()[0])
        t.restore("""$old,"pinned":{}}}""")
        assertEquals(emptyList(), t.headers().filter { "." in it })
    }

    @Test fun morePagingKeepsEarlierPagesAndStopsAtTheEnd() {
        val t = make("sort=id&per_page=15", paging = PagingMode.MORE)
        fun shape() = t.view().let { listOf(it.rows.size, it.from, it.to, it.page) }
        assertEquals(listOf(15, 1, 15, 1), shape())
        assertTrue(t.loadMore())
        assertEquals(listOf(30, 1, 30, 2), shape())
        assertTrue(t.loadMore())
        assertFalse(t.loadMore())
        assertEquals(40, t.view().rows.size)
        t.setPagingMode(PagingMode.PAGES)
        assertEquals(listOf(10, 31, 40, 3), shape())
        assertFalse(t.loadMore())
    }

    @Test fun cellsReadAsInTheLocale() {
        fun cells(query: String, locale: Locale) = make(query, locale).view().rows.map { r -> r.cells.associate { it.id to it.text } }
        val (elodie, oscar) = cells("ids=5,20&sort=id", Locale.US)
        assertEquals("Feb 29, 2028", elodie["joined"])
        assertEquals("123,456,789,012,345,678.12", elodie["score"])
        assertEquals("-1,000,000,000,000,000,000.00", oscar["score"])
        assertEquals(listOf("35", "false", "Élodie Martin"), listOf(elodie["age"], elodie["remote"], elodie["name"]))
        val ann = cells("ids=1", Locale("id", "ID"))[0]
        assertEquals("1.250.000,00", ann["score"])
        assertEquals("15 Jan 2026", ann["joined"])
    }

    private class Item(val id: Int, val amount: BigDecimal?, val day: LocalDate?)

    @Test fun rowsCanBeAnyClass() {
        val spec = defineTable(
            """{"v":1,"rowId":"id","columns":[{"id":"id","title":"ID","kind":"int"},{"id":"amount","title":"Amount","kind":"decimal","sortable":true,"format":"idr"},
              {"id":"day","title":"Day","kind":"date"}],"filters":[{"name":"from","column":"day","op":"gte"}],"sort":{"default":"amount"}}""",
        )
        val items = listOf(Item(1, BigDecimal("5"), LocalDate.of(2026, 1, 2)), Item(2, BigDecimal("-1.50"), LocalDate.of(2025, 1, 2)), Item(3, null, null))
        val t = Table(spec, LocalRows(items), Locale("id", "ID")) { row, column -> when (column) { "id" -> row.id; "amount" -> row.amount; else -> row.day } }
        assertEquals(listOf("2", "1", "3"), t.view().rows.map { it.id })
        assertEquals("Rp5,00", t.view().rows[1].cells[1].text.filter { !it.isWhitespace() && it != '\u00a0' })
        assertEquals("", t.view().rows[2].cells[1].text)
        t.setFilter("from", LocalDate.of(2026, 1, 1))
        assertEquals(listOf("1"), t.view().rows.map { it.id })
        t.setRows(items + Item(4, BigDecimal.ONE, LocalDate.of(2026, 5, 5)))
        assertEquals(listOf("4", "1"), t.view().rows.map { it.id })
    }

    @Test fun manyRowsInMemoryAreReported() {
        assertEquals(listOf("source" to "too_many_rows"), make(limit = 39).codes())
        assertEquals(emptyList(), make(limit = 40).codes())
    }

    @Test fun listenersGetEveryChangeUntilStopped() {
        val t = make()
        val seen = ArrayList<TableView<Row>>()
        val stop = t.subscribe { seen.add(it) }
        t.setSearch("ann")
        t.select(listOf("1"))
        assertEquals(2, seen.size)
        assertEquals(1, seen[1].selection.count)
        stop()
        t.setSearch("")
        t.subscribe { seen.add(it) }
        t.destroy()
        t.setSearch("x")
        assertEquals(2, seen.size)
    }

    @Test fun aServerActionGetsTheSelection() {
        val t = make("team=dev&page=2")
        t.selectAllMatching()
        t.unselect(listOf("3"))
        assertEquals(Selection(true, emptyList(), listOf("3"), "team=dev"), t.selection())
        assertFalse(t.isSelected("3"))
        assertTrue(t.isSelected("4"))
    }

    @Test fun csvGuardsAValueThatIsNotOfItsKind() = runBlocking {
        val odd = defineTable("""{"v":1,"rowId":"id","columns":[{"id":"id","title":"ID","kind":"int"},{"id":"a","title":"A","kind":"decimal"},{"id":"d","title":"D","kind":"date"}]}""")
        val rows = listOf(mapOf("id" to 1, "a" to "=1+1", "d" to "@SUM(1)"), mapOf("id" to 2, "a" to "-0.5", "d" to "2026-01-02"))
        assertEquals("ID,A,D\r\n1,'=1+1,'@SUM(1)\r\n2,-0.5,2026-01-02\r\n", Table(odd, LocalRows(rows), Locale.ENGLISH).exportCsv(ExportRows.MATCHING))
    }

    @Test fun aNulInAQueryGivenAsAMapIsABadValue() {
        val r = readQuery(Spec.people, mapOf("q" to "a\u0000b"))
        assertEquals("", r.state.search)
        assertEquals(listOf(ProblemCode.BAD_VALUE), r.problems.map { it.code })
    }

    @Test fun formattedCsvStillGuardsTexts() = runBlocking {
        val lines = make("ids=8,20&sort=id", Locale.US).exportCsv(ExportRows.MATCHING, formatted = true).split("\r\n")
        assertEquals(4, lines.size)
        assertTrue(",'=SUM(A1:A9)" in lines[1], lines[1])
        assertTrue("\"-1,000,000,000,000,000,000.00\"" in lines[2], lines[2])
    }

    @Test fun aQueryCanBeTextOrAMap() {
        val text = readQuery(Spec.people, "?status=away,new&ids=3&ids=7&q=ann")
        assertEquals(text, readQuery(Spec.people, mapOf("status" to "away,new", "ids" to listOf(3, "7"), "q" to "ann", "other" to mapOf("x" to 1))))
        val broken = readQuery(Spec.people, mapOf("q" to "\ud800", "team" to mapOf("a" to 1)))
        assertEquals(listOf("q" to "bad_value", "team" to "bad_value"), broken.problems.map { it.param to it.code.wire })
        assertEquals("q=ann&status=away,new&ids=3,7", writeQuery(Spec.people, text.state))
    }

    @Test fun naturalOrder() {
        val sorted = listOf("", " x", "_a", "2", "10", "Item 2", "item 10", "Item 10b", "resume", "résumé 1", "z")
        assertEquals(sorted, sorted.shuffled().sortedWith(NaturalOrder))
        assertEquals(0, NaturalOrder.compare("ÉCOLE 007", "ecole 7"))
    }

    // ----- the definition -----

    private fun base(): MutableMap<String, Any?> = mutableMapOf(
        "v" to 1,
        "rowId" to "id",
        "columns" to mutableListOf<MutableMap<String, Any?>>(
            mutableMapOf("id" to "id", "title" to "ID", "kind" to "int", "sortable" to true),
            mutableMapOf("id" to "name", "title" to "Name", "kind" to "text", "searchable" to true, "sortable" to true),
            mutableMapOf("id" to "status", "title" to "Status", "kind" to "text", "allowed" to mutableListOf("open", "late")),
            mutableMapOf("id" to "due", "title" to "Due", "kind" to "date", "sortable" to true),
        ),
        "filters" to mutableListOf<MutableMap<String, Any?>>(mutableMapOf("name" to "status", "column" to "status", "op" to "in")),
        "sort" to mapOf("default" to "-due"),
    )

    @Test fun aGoodDefinitionGetsItsDefaults() {
        val t = defineTable(base())
        assertEquals(Search("q", 100), t.search)
        assertEquals(listOf(20, 100, 3), listOf(t.pageSize, t.maxPageSize, t.maxSort))
        assertEquals(listOf(SortItem("due", true)), t.defaultSort)
        assertEquals(listOf(Align.END, Align.START), t.columns.take(2).map { it.align })
        assertEquals(Format.DATE, t.columns[3].format)
    }

    @Test fun theFieldsForEditingAndPinningAreRead() {
        val t = defineTable(base().apply {
            val name = (this["columns"] as List<MutableMap<String, Any?>>)[1]
            name["editable"] = true
            name["required"] = true
            name["pin"] = "start"
        })
        assertEquals(listOf<Any?>(true, true, Pin.START), t.columns[1].let { listOf(it.editable, it.required, it.pin) })
    }

    @Test fun sortByAllowedUsesTheListThenOtherValuesThenEmptyOnes() {
        val spec = defineTable(
            mapOf(
                "v" to 1,
                "rowId" to "id",
                "columns" to listOf(
                    mapOf("id" to "id", "title" to "ID", "kind" to "int"),
                    mapOf("id" to "level", "title" to "Level", "kind" to "text", "allowed" to listOf("low", "medium", "high"), "sortable" to true, "sortBy" to "allowed"),
                ),
            ),
        )
        val rows = listOf("high", null, "zzz", "low", "aaa", "medium", "", "low").mapIndexed { i, v -> mapOf<String, Any?>("id" to i + 1L, "level" to v) }
        val t = Table(spec, LocalRows(rows), Locale.ENGLISH, "sort=level")
        assertEquals(listOf("4", "8", "6", "1", "5", "3", "2", "7"), t.ids())
        t.sortBy("level")
        assertEquals(listOf("1", "6", "4", "8", "3", "5", "2", "7"), t.ids())
    }

    @Test fun eachMistakeIsNamedByItsField() {
        fun fails(field: String, change: MutableMap<String, Any?>.() -> Unit) =
            assertEquals(field, assertFailsWith<TableSpecError>(field) { defineTable(base().apply(change)) }.field)
        fun columns(field: String, at: Int, key: String, value: Any?) = fails(field) { (this["columns"] as List<MutableMap<String, Any?>>)[at][key] = value }
        fun filter(field: String, name: String, column: String, op: String) =
            fails(field) { (this["filters"] as MutableList<Any?>).add(mapOf("name" to name, "column" to column, "op" to op)) }
        fails("v") { this["v"] = 2 }
        fails("columns") { this["columns"] = emptyList<Any>() }
        fails("columns[4].id") { (this["columns"] as MutableList<Any?>).add(mapOf("id" to "name", "title" to "Again", "kind" to "text")) }
        columns("columns[1].id", 1, "id", "1name")
        columns("columns[1].kind", 1, "kind", "string")
        columns("columns[1].title", 1, "title", "")
        columns("columns[0].searchable", 0, "searchable", true)
        columns("columns[2].sortBy", 2, "sortBy", "title")
        columns("columns[0].sortBy", 0, "sortBy", "allowed")
        columns("columns[0].allowed", 0, "allowed", listOf("1"))
        columns("columns[2].allowed[1]", 2, "allowed", listOf("open", "open"))
        columns("columns[2].allowed[0]", 2, "allowed", listOf(" open"))
        columns("columns[1].format", 1, "format", "idr")
        columns("columns[1].dbColumn", 1, "dbColumn", "a.b.c")
        columns("columns[1].priority", 1, "priority", 4)
        columns("columns[1].width", 1, "width", 0)
        columns("columns[0].editable", 0, "editable", true) // the row id
        columns("columns[1].editable", 1, "editable", "yes")
        columns("columns[1].required", 1, "required", true) // only an editable column
        columns("columns[1].pin", 1, "pin", "left")
        columns("columns[1].colour", 1, "colour", "red")
        fails("rowId") { this["rowId"] = "nope" }
        fails("rowId") { this["rowId"] = "due" }
        filter("filters[1].column", "x", "nope", "eq")
        filter("filters[1].op", "x", "id", "contains")
        filter("filters[1].op", "x", "name", "gt")
        for (name in listOf("sort", "page", "per_page", "pg_v", "q", "status")) filter("filters[1].name", name, "name", "eq")
        for (sort in listOf("name,-due,id,status", "status", "due,-due")) fails("sort.default") { this["sort"] = mapOf("default" to sort) }
        fails("sort.maxColumns") { this["sort"] = mapOf("maxColumns" to 4) }
        fails("paging.maxSize") { this["paging"] = mapOf("size" to 50, "maxSize" to 20) }
        fails("paging.size") { this["paging"] = mapOf("size" to 0) }
        fails("search.name") { this["search"] = mapOf("name" to "sort") }
        fails("search.maxLength") { this["search"] = mapOf("maxLength" to 201) }
        fails("extra") { this["extra"] = 1 }
        fails("search") {
            (this["columns"] as List<MutableMap<String, Any?>>)[1]["searchable"] = false
            assertNull(defineTable(this).search)
            this["search"] = mapOf("name" to "q")
        }
    }

    @Test fun theDefinitionIsACopy() {
        val spec = base()
        val t = defineTable(spec)
        ((spec["columns"] as List<MutableMap<String, Any?>>)[2]["allowed"] as MutableList<String>).add("evil")
        assertEquals(listOf("open", "late"), t.column("status").allowed)
    }
}
