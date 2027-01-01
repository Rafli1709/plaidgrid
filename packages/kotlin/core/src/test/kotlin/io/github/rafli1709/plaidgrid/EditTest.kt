// SPDX-License-Identifier: MIT
// Editing through the table. What a new value may be is pinned by spec/cases/edit.json, which CasesTest runs.

package io.github.rafli1709.plaidgrid

import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.yield

class EditTest {
    private val spec = defineTable(
        """{"v":1,"rowId":"id","columns":[
          {"id":"id","title":"Id","kind":"int","sortable":true},
          {"id":"name","title":"Name","kind":"text","sortable":true,"searchable":true,"editable":true,"required":true},
          {"id":"age","title":"Age","kind":"int","sortable":true,"editable":true},
          {"id":"price","title":"Price","kind":"decimal","editable":true},
          {"id":"due","title":"Due","kind":"date","editable":true},
          {"id":"done","title":"Done","kind":"bool","editable":true},
          {"id":"city","title":"City","kind":"text"}],
          "filters":[{"name":"city","column":"city","op":"eq"}],"sort":{"default":"name"}}""",
    )

    private fun person(id: Long, name: String, age: Long?, price: String, due: String, done: Boolean, city: String): Row =
        mapOf("id" to id, "name" to name, "age" to age, "price" to price, "due" to due, "done" to done, "city" to city)

    private val people = listOf(
        person(1, "Ann", 30, "10.50", "2026-01-05", false, "Solo"),
        person(2, "Budi", null, "99999999999999.5", "2026-02-01", true, "Bogor"),
        person(3, "Cici", 41, "1", "2026-03-01", false, "Solo"),
    )

    private fun table(rows: List<Row> = people, save: (suspend (Change<Row>) -> Any?)? = null) = Table(spec, LocalRows(rows), Locale.ENGLISH, save = save)

    private fun run(test: suspend CoroutineScope.() -> Unit) = runBlocking {
        withTimeout(10000) {
            coroutineScope {
                test()
                coroutineContext.cancelChildren()
            }
        }
    }

    private fun Table<Row>.names() = view().rows.map { it.row["name"] }
    private fun Table<Row>.row(at: Int) = view().rows[at].row
    private fun EditResult.codes() = problems.map { it.column + ":" + it.code }

    // ----- rows in memory -----

    @Test fun anEditShowsAtOnceAndTheRowStaysWhereItIs() = run {
        val t = table()
        val seen = ArrayList<Any?>()
        t.subscribe { seen.add(it.rows[0].row["name"]) }
        assertEquals(EditResult(true, mapOf("name" to "Zed", "age" to 31L)), t.edit("1", mapOf("name" to "  Zed  ", "age" to "31")))
        assertEquals(listOf<Any?>("Zed", "Budi", "Cici"), t.names())
        assertEquals("31", t.view().rows[0].cells[2].text)
        assertEquals("Ann", people[0]["name"], "the caller's row is not changed")
        assertEquals("Zed", seen.last())
        t.setPageSize(2)
        t.goToPage(2)
        assertEquals(listOf<Any?>("Cici"), t.names(), "another page keeps the order")
        t.sortBy("name")
        t.setPageSize(20)
        assertEquals(listOf<Any?>("Budi", "Cici", "Zed"), t.names(), "the next sort uses the new value")
        t.setSearch("zed")
        assertEquals(listOf<Any?>("Zed"), t.names())
        assertTrue("Zed,31" in t.exportCsv(ExportRows.MATCHING))
    }

    @Test fun aNewRowFromTheCallerWinsOverAnEdit() = run {
        val t = table()
        t.edit("1", mapOf("age" to 50))
        t.edit("3", mapOf("age" to 51))
        t.setRows(listOf(people[0] + ("age" to 99L), people[1], people[2]))
        assertEquals(listOf<Any?>(99L, null, 51L), t.view().rows.map { it.row["age"] }, "the row that is still the same one keeps its edit")
    }

    @Test fun aRowTheSaveFunctionChangedItselfNeedsNoCopy() = run {
        val own = people.map { it.toMutableMap() }
        val t = table(own) { change -> own.first { it["id"].toString() == change.id }.putAll(change.changes) }
        t.edit("3", mapOf("age" to 12))
        assertSame<Row>(own[2], t.row(2), "the caller's own object")
        own[2]["age"] = 13L
        t.refresh()
        assertEquals(13L, t.row(2)["age"])
    }

    @Test fun puttingOneValueBackKeepsTheOtherEdits() = run {
        val t = table()
        t.edit("1", mapOf("age" to 31))
        t.edit("1", mapOf("name" to "Zed"))
        t.edit("1", mapOf("name" to "Ann"))
        assertEquals(listOf<Any?>("Ann", 31L), listOf(t.row(0)["name"], t.row(0)["age"]))
        t.edit("1", mapOf("age" to 30))
        assertSame(people[0], t.row(0), "nothing is left of the edits")
    }

    @Test fun valuesAreHeldInTheTypeTheRowUsedAndNoDigitIsLost() = run {
        val t = table()
        t.edit("1", mapOf("price" to "12.5", "done" to "yes", "due" to LocalDate.of(2027, 5, 9), "age" to ""))
        assertEquals(listOf<Any?>("12.5", true, "2027-05-09", null), t.row(0).let { listOf(it["price"], it["done"], it["due"], it["age"]) })
        t.edit("2", mapOf("age" to "7", "price" to "123456789012345678"))
        assertEquals(listOf<Any?>(7L, "123456789012345678"), t.row(1).let { listOf(it["age"], it["price"]) })

        suspend fun price(before: Any?, typed: String): Any? = table(listOf(people[0] + ("price" to before))).let { u ->
            u.edit("1", mapOf("price" to typed))
            u.row(0)["price"]
        }
        assertEquals(2.5, price(1.0, "2.50"))
        assertEquals(2.5, price(1L, "2.5"), "a whole number in JSON may get a fraction")
        assertEquals(3L, price(1L, "3"))
        assertEquals(BigDecimal("2.5"), price(BigDecimal("1.00"), "2.50"))
        assertEquals("123456789012345678.12", price(1.0, "123456789012345678.12"), "a text where a number would round")
        assertEquals(0.5, price(null, "0.5"))

        // A yes or no kept as 1 or 0 stays one, also in a cell that was empty.
        val v = table(listOf(people[0] + ("done" to 0L), people[1] + ("done" to null)))
        v.edit("1", mapOf("done" to true))
        v.edit("2", mapOf("done" to "no"))
        assertEquals(listOf<Any?>(1L, 0L), v.view().rows.map { it.row["done"] })
    }

    @Test fun aWrongValueSavesNothingAndAValueThatIsThereAlreadyIsNotSaved() = run {
        val saved = ArrayList<Change<Row>>()
        val t = table { saved.add(it) }
        val wrong = t.edit("1", mapOf("name" to " ", "age" to "4.5", "price" to "2"))
        assertFalse(wrong.ok)
        assertEquals(listOf("name:required", "age:bad_value"), wrong.codes())
        assertEquals(EditResult(true), t.edit("1", mapOf("price" to "10.5", "done" to false, "name" to "Ann", "due" to "2026-01-05", "age" to 30)))
        assertEquals(EditResult(true), t.edit("2", mapOf("age" to "")))
        assertEquals(EditResult(true), t.edit("1", emptyMap()))
        assertEquals(emptyList(), saved)
        t.edit("1", mapOf("price" to "11"))
        assertEquals(listOf(Change("1", mapOf("price" to "11"), people[0])), saved)
        assertEquals(listOf(":not_found"), t.edit("9", mapOf("age" to 1)).codes())
    }

    @Test fun aSaveThatThrowsRefusesTheChangeAndWhatItGivesBackIsKept() = run {
        var refuse = true
        val t = table { change ->
            if (refuse) error("Only the owner may change this")
            mapOf("seen" to "today", "id" to 77, "name" to change.changes["name"].toString().uppercase())
        }
        assertEquals(EditResult(false, problems = listOf(EditProblem("", EditCode.SAVE_FAILED, "Only the owner may change this"))), t.edit("1", mapOf("name" to "Zed")))
        assertEquals("Ann", t.row(0)["name"])
        refuse = false
        assertEquals(mapOf<String, Any?>("name" to "ZED", "seen" to "today"), t.edit("1", mapOf("name" to "Zed")).changes, "the row id is never changed")
        assertEquals(listOf<Any?>("1", "today"), listOf(t.view().rows[0].id, t.row(0)["seen"]))
    }

    @Test fun aTimeoutInsideTheSaveIsARefusalAndACancelledEditIsNot() = run {
        val t = table { change -> if (change.changes["age"] == 1L) withTimeout(5) { delay(5000) } else delay(5000) }
        assertEquals(listOf(":save_failed"), t.edit("1", mapOf("age" to 1)).codes())
        var after = false
        val job = launch(start = CoroutineStart.UNDISPATCHED) {
            t.edit("1", mapOf("age" to 2))
            after = true
        }
        job.cancelAndJoin()
        assertFalse(after)
        assertEquals(30L, t.row(0)["age"])
    }

    @Test fun changesToOneRowAreSavedOneAfterAnother() = run {
        val log = ArrayList<String>()
        val release = CompletableDeferred<Unit>()
        val t = table { change ->
            val at = change.id + ":" + change.changes["age"]
            log.add("start $at")
            if (at == "1:1") release.await()
            log.add("end $at")
        }
        val all = listOf("1" to 1, "1" to 2, "3" to 3).map { (id, age) -> async { t.edit(id, mapOf("age" to age)) } }
        repeat(5) { yield() }
        assertEquals(listOf("start 1:1", "start 3:3", "end 3:3"), log, "another row does not wait")
        release.complete(Unit)
        assertTrue(all.all { it.await().ok })
        assertEquals(listOf("end 1:1", "start 1:2", "end 1:2"), log.drop(3))
        assertEquals(2L, t.row(0)["age"])
    }

    @Test fun aProgrammingMistakeIsAnError() = run {
        val t = table()
        assertFailsWith<IllegalArgumentException> { t.edit("1", mapOf("nope" to 1)) }
        assertFailsWith<IllegalArgumentException> { t.edit("1", mapOf("city" to "x")) }
        assertEquals(listOf("name", "age", "price", "due", "done"), t.view().headers.filter { it.editable }.map { it.id })
    }

    // ----- rows of a class -----

    private data class Item(val id: Int, val client: String, val amount: BigDecimal?, val count: Int, val day: LocalDate?, val sent: LocalDateTime)

    private val itemSpec = defineTable(
        """{"v":1,"rowId":"id","columns":[{"id":"id","title":"ID","kind":"int"},{"id":"client","title":"Client","kind":"text","editable":true},
          {"id":"amount","title":"Amount","kind":"decimal","editable":true},{"id":"count","title":"Count","kind":"int","editable":true},
          {"id":"day","title":"Day","kind":"date","editable":true},{"id":"sent","title":"Sent","kind":"date","editable":true}]}""",
    )
    private val items = listOf(
        Item(1, "Ann", null, 5, null, LocalDateTime.of(2026, 1, 2, 9, 30)),
        Item(2, "Budi", BigDecimal("1.50"), 6, LocalDate.of(2026, 1, 1), LocalDateTime.of(2026, 1, 3, 10, 0)),
    )

    private fun item(row: Item, column: String): Any? =
        when (column) { "id" -> row.id; "client" -> row.client; "amount" -> row.amount; "count" -> row.count; "day" -> row.day; "sent" -> row.sent; else -> error(column) }

    private fun with(row: Item, c: Map<String, Any?>): Item = row.copy(
        client = c.getOrElse("client") { row.client } as String, amount = c.getOrElse("amount") { row.amount } as BigDecimal?,
        count = c.getOrElse("count") { row.count } as Int, day = c.getOrElse("day") { row.day } as LocalDate?, sent = c.getOrElse("sent") { row.sent } as LocalDateTime,
    )

    @Test fun rowsOfAClassAreWrittenByTheCaller() = run {
        val saved = ArrayList<Map<String, Any?>>()
        val t = Table(itemSpec, LocalRows(items), save = { saved.add(it.changes) }, write = ::with, read = ::item)
        // The first row has no amount and no day yet: the other rows show which types they have.
        assertTrue(t.edit("1", mapOf("client" to "Zed", "amount" to "12.50", "count" to "7", "day" to "2026-05-09", "sent" to "2026-05-10")).ok)
        assertEquals(Item(1, "Zed", BigDecimal("12.5"), 7, LocalDate.of(2026, 5, 9), LocalDateTime.of(2026, 5, 10, 9, 30)), t.view().rows[0].row)
        assertEquals("Ann", items[0].client)
        // An Int cannot hold it: refused before anything is saved, in place of a crash.
        assertEquals(listOf("count:bad_value"), t.edit("1", mapOf("count" to "3000000000")).codes())
        assertEquals(1, saved.size)
    }

    @Test fun rowsOfAClassWithoutWriteCannotBeEdited() = run {
        val t = Table(itemSpec, LocalRows(items), read = ::item)
        assertFalse(t.view().headers.any { it.editable })
        assertFailsWith<IllegalStateException> { t.edit("1", mapOf("client" to "Zed")) }
    }

    // ----- rows from a server -----

    private fun answer(rows: List<Row>) = ServerAnswer(rows, rows.size, 1, 20)

    @Test fun serverRowsNeedSave() = run {
        val t = Table(spec, RemoteRows(this) { answer(people) })
        t.settled()
        assertFalse(t.view().headers.any { it.editable })
        assertFailsWith<IllegalStateException> { t.edit("1", mapOf("name" to "x")) }
    }

    @Test fun aSavedServerRowShowsAndALoadThatWasRunningIsAskedAgain() = run {
        var asked = 0
        val gate = CompletableDeferred<Unit>()
        val server = people.map { it.toMutableMap() }
        val t = Table(
            spec,
            RemoteRows(this) {
                asked++
                val now = server.map { it.toMap() }
                if (asked == 2) gate.await()
                answer(now)
            },
            save = { change -> server.first { it["id"].toString() == change.id }.putAll(change.changes) },
        )
        t.settled()
        assertTrue(t.view().headers[1].editable)
        t.edit("1", mapOf("name" to "Anna"))
        assertEquals<Any?>("Anna" to 1, t.row(0)["name"] to asked)
        t.sortBy("age")
        while (asked < 2) yield()
        t.edit("1", mapOf("name" to "Anne")) // while the second load is still waiting
        gate.complete(Unit)
        t.settled()
        assertEquals<Any?>("Anne" to 3, t.row(0)["name"] to asked, "the older answer does not bring the old name back")
    }

    @Test fun withShowMoreARowOnAnEarlierPageCanBeEdited() = run {
        val load: suspend (String) -> ServerAnswer<Row> = { query ->
            val v = Table(Spec.people, LocalRows(Spec.rows), Locale.ENGLISH, query).view()
            ServerAnswer(v.rows.map { it.row }, v.total, v.page, v.perPage)
        }
        val t = Table(Spec.people, RemoteRows(this, load), Locale.ENGLISH, "sort=id", PagingMode.MORE, save = {})
        t.settled()
        t.loadMore()
        t.settled()
        assertTrue(t.edit("2", mapOf("age" to 77)).ok)
        assertTrue(t.edit("12", mapOf("remote" to null)).ok)
        assertEquals(listOf<Any?>(20, 77L, null), t.view().rows.let { listOf(it.size, it[1].row["age"], it[11].row["remote"]) })
        assertEquals(listOf(":not_found"), t.edit("40", mapOf("age" to 1)).codes(), "a page that was never loaded")
    }

    @Test fun rowsThatCameWhileAChangeWasBeingSavedGetItToo() = run {
        val gate = CompletableDeferred<Unit>()
        val t = table { gate.await() }
        val edit = async(start = CoroutineStart.UNDISPATCHED) { t.edit("1", mapOf("age" to 9)) }
        t.setRows(listOf(people[0] + ("city" to "Jogja"), people[1]))
        gate.complete(Unit)
        assertTrue(edit.await().ok)
        assertEquals(listOf<Any?>("Jogja", 9L), listOf(t.row(0)["city"], t.row(0)["age"]))
    }

    @Test fun aSaveThatEndsAfterTheTableDoesNotShow() = run {
        val gate = CompletableDeferred<Unit>()
        val t = table { gate.await() }
        val edit = async(start = CoroutineStart.UNDISPATCHED) { t.edit("1", mapOf("age" to 9)) }
        t.destroy()
        gate.complete(Unit)
        assertTrue(edit.await().ok)
        assertEquals(30L, t.row(0)["age"])
    }

    // ----- reading a change -----

    @Test fun aRowIdThatIsATextIsTakenAsItIs() {
        val texts = defineTable("""{"v":1,"rowId":"no","columns":[{"id":"no","title":"No","kind":"text"},{"id":"ok","title":"Ok","kind":"bool","editable":true}]}""")
        fun id(value: Any?) = readEdit(texts, mapOf("id" to value, "changes" to mapOf("ok" to true))).let { it.id to it.problems.map { p -> p.column } }
        assertEquals(" INV-1 " to emptyList(), id(" INV-1 "))
        for (wrong in listOf("", 5, null, "a\u0000", "\ud800", "x".repeat(201))) assertEquals("" to listOf("no"), id(wrong))
    }

    @Test fun wholeNumbersInJsonMustBeExact() {
        fun age(json: String) = readEdit(Spec.people, """{"id":1,"changes":{"age":$json}}""").let { it.changes["age"] ?: it.problems.single().code.wire }
        assertEquals(listOf("9007199254740991", "41", "bad_value", "bad_value"), listOf("9007199254740991", "41.0", "9007199254740993", "1e300").map { age(it) })
        assertEquals("9007199254740993", age("\"9007199254740993\""))
        assertEquals("", readEdit(Spec.people, """{"id":9007199254740993,"changes":{"age":1}}""").id)
    }

    @Test fun checkEditTakesKotlinsOwnValues() {
        fun check(column: String, value: Any?) = checkEdit(Spec.people.column(column), value).let { it.value ?: it.code?.wire }
        assertEquals("2026-05-09", check("joined", LocalDate.of(2026, 5, 9)))
        assertEquals("2026-05-09", check("joined", LocalDateTime.of(2026, 5, 9, 23, 59)))
        assertEquals("999999999999999999", check("age", 999999999999999999L), "a Long is exact")
        assertEquals("12.5", check("score", BigDecimal("12.500")))
        assertEquals(listOf<Any?>("bad_value", "bad_value", "bad_value"), listOf(check("score", Double.NaN), check("age", 1.5), check("note", 'x')))
        assertEquals("too_long", check("note", "😀".repeat(EDIT_TEXT_MAX + 1)))
        assertEquals(EDIT_TEXT_MAX * 2, check("note", "😀".repeat(EDIT_TEXT_MAX))!!.length, "characters, not UTF-16 units")
        assertNull(check("note", null))
    }
}
