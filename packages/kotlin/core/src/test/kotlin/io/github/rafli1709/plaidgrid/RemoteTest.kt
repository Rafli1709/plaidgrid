// SPDX-License-Identifier: MIT
// Server rows: a stand-in server answers from the same 40 rows, by the same core rules.

package io.github.rafli1709.plaidgrid

import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout

/** Answers like a v1 server: reads the query, filters, sorts, pages, and moves nothing past the end (the client does). */
private fun answer(query: String): ServerAnswer<Row> {
    val v = Table(Spec.people, LocalRows(Spec.rows), Locale.ENGLISH, query).view()
    val read = readQuery(Spec.people, query)
    val page = read.state.page
    return ServerAnswer(if (page > v.pages) emptyList() else v.rows.map { it.row }, v.total, page, v.perPage, read.problems)
}

class RemoteTest {
    private class Server(private val scope: CoroutineScope, private val wait: (String) -> Long = { 0 }) {
        val calls = ArrayList<String>()
        val finished = ArrayList<String>()
        val source = RemoteRows(scope) { query ->
            calls.add(query)
            delay(wait(query))
            finished.add(query)
            answer(query)
        }

        fun table(query: String = "", paging: PagingMode = PagingMode.PAGES, printed: ServerAnswer<Row>? = null) =
            Table(Spec.people, source, Locale.ENGLISH, query, paging, printed)
    }

    private fun run(wait: (String) -> Long = { 0 }, test: suspend CoroutineScope.(Server) -> Unit) = runBlocking {
        withTimeout(10000) {
            coroutineScope {
                test(Server(this, wait))
                coroutineContext.cancelChildren()
            }
        }
    }

    private fun TableView<Row>.ids() = rows.map { it.id }
    private fun ids(range: IntRange) = range.map { it.toString() }

    @Test fun loadsTheFirstPageAtOnce() = run { s ->
        val t = s.table("sort=id")
        assertEquals(Status.LOADING, t.view().status)
        val v = t.settled()
        assertEquals(Status.READY, v.status)
        assertEquals(ids(1..10), v.ids())
        assertEquals(listOf(40, 4, 1, 10), listOf(v.total, v.pages, v.from, v.to))
        assertEquals(listOf("sort=id"), s.calls)
    }

    @Test fun lateAnswersAreDropped() = run({ if (it == "q=a") 50 else 5 }) { s ->
        val t = s.table()
        t.settled()
        t.setSearch("a")
        delay(1)
        t.setSearch("ann")
        assertEquals(listOf("1"), t.settled().ids())
        delay(80)
        assertEquals(listOf("1"), t.view().ids())
        assertEquals(listOf("", "q=a", "q=ann"), s.calls)
        assertEquals(listOf("", "q=ann"), s.finished)
    }

    @Test fun aPageThatIgnoresCancellingIsDroppedToo() = run { _ ->
        val t = Table(Spec.people, RemoteRows(this) { q ->
            // A load that swallows the cancel and answers anyway.
            if (q == "q=a") runCatching { delay(20) }
            answer(q)
        })
        t.settled()
        t.setSearch("a")
        delay(1)
        t.setSearch("ann")
        assertEquals(listOf("1"), t.settled().ids())
        delay(40)
        assertEquals(listOf("1"), t.view().ids())
    }

    @Test fun aPagePastTheEndAsksOnceMoreForTheLastPage() = run { s ->
        val v = s.table("team=ops&page=5").settled()
        assertEquals(1 to 9, v.page to v.rows.size)
        assertEquals(listOf("team=ops&page=5", "team=ops"), s.calls)
    }

    @Test fun theServersPageSizeAndProblemsAreUsed() = run { s ->
        val v = s.table("per_page=99").settled()
        assertEquals(25, v.perPage)
        assertEquals(listOf("per_page" to ProblemCode.PER_PAGE_CAPPED), v.problems.map { it.param to it.code }) // found by both, shown once
        val u = Table(Spec.people, RemoteRows(this) { q -> answer(q).copy(ignored = listOf(Problem("from", ProblemCode.BAD_VALUE, "x"))) })
        assertEquals(listOf("from" to ProblemCode.BAD_VALUE), u.settled().problems.map { it.param to it.code })
    }

    @Test fun aFailedLoadKeepsTheOldRowsAndRefreshTriesAgain() = run { _ ->
        var fail = false
        val t = Table(Spec.people, RemoteRows(this) { q -> if (fail) error("Network down") else answer(q) }, query = "sort=id")
        t.settled()
        fail = true
        t.goToPage(2)
        var v = t.settled()
        assertEquals(Status.ERROR to "Network down", v.status to v.error?.message)
        assertEquals("1", v.rows[0].id)
        fail = false
        t.refresh()
        v = t.settled()
        assertEquals(Status.READY to null, v.status to v.error)
        assertEquals("11", v.rows[0].id)
    }

    @Test fun aTimeoutInsideTheLoadIsAnError() = run { _ ->
        val t = Table<Row>(Spec.people, RemoteRows(this) { withTimeout(5) { delay(1000); answer(it) } })
        assertEquals(Status.ERROR, t.settled().status)
    }

    @Test fun aBrokenAnswerIsAnError() = run { _ ->
        val t = Table(Spec.people, RemoteRows(this) { answerFromJson("""{"rows":"x"}""") })
        assertEquals(Status.ERROR, t.settled().status)
        assertFailsWith<IllegalArgumentException> { answerFromJson("""{"rows":[],"total":1.5,"page":1,"perPage":10}""") }
        val good = answerFromJson("""{"v":1,"rows":[{"id":1}],"total":1,"page":1,"perPage":10,"ignored":[{"param":"x","code":"new_code"},7]}""")
        assertEquals(ServerAnswer<Row>(listOf(mapOf("id" to 1L)), 1, 1, 10, listOf(Problem("x", ProblemCode.BAD_VALUE))), good)
    }

    @Test fun morePagingAsksOnlyForTheNextPage() = run { s ->
        val t = s.table("sort=id", PagingMode.MORE)
        t.settled()
        t.loadMore()
        val v = t.settled()
        assertEquals(ids(1..20), v.ids())
        assertEquals(1 to 20, v.from to v.to)
        assertEquals(listOf("sort=id", "sort=id&page=2"), s.calls)
        t.setFilter("team", "dev")
        assertEquals(10, t.settled().rows.size)
        assertEquals("team=dev&sort=id", s.calls.last())
    }

    @Test fun morePagingFromAQueryLoadsEveryPageUpToIt() = run { s ->
        assertEquals(30, s.table("sort=id&page=3", PagingMode.MORE).settled().rows.size)
        assertEquals(listOf("sort=id", "sort=id&page=2", "sort=id&page=3"), s.calls)
    }

    @Test fun csvOfAllMatchingRowsAsksForBigPages() = run { s ->
        val t = s.table("sort=id")
        t.settled()
        assertEquals(42, t.exportCsv(ExportRows.MATCHING).split("\r\n").size)
        assertEquals(listOf("sort=id&per_page=25", "sort=id&page=2&per_page=25"), s.calls.drop(1))
    }

    @Test fun aFilterFormAsksOnce() = run { s ->
        val t = s.table("sort=id")
        t.settled()
        t.setFilters(mapOf("team" to "dev", "min_age" to 30, "status" to listOf("active", "away"), "city" to null, "from" to "x"))
        val v = t.settled()
        assertEquals(listOf("sort=id", "status=active,away&team=dev&min_age=30&sort=id"), s.calls)
        assertEquals(listOf("from" to ProblemCode.BAD_VALUE), v.problems.map { it.param to it.code })
    }

    @Test fun selectionWorksAcrossPages() = run { s ->
        val t = s.table("sort=id")
        t.settled()
        t.selectAllMatching()
        t.unselect(listOf("2"))
        t.goToPage(2)
        assertEquals(SelectionView(39, PageSelection.ALL, true), t.settled().selection)
    }

    @Test fun destroyStopsTheLoadAndTheListeners() = run({ 20 }) { s ->
        val t = s.table()
        var calls = 0
        t.subscribe { calls++ }
        delay(1)
        t.destroy()
        t.settled()
        delay(40)
        assertEquals(0, calls)
        assertEquals(1 to 0, s.calls.size to s.finished.size)
    }

    @Test fun anAnswerAlreadyHereIsShownAtOnce() = run { s ->
        val t = s.table("sort=id&page=2", printed = answer("sort=id&page=2"))
        val v = t.view()
        assertEquals(Status.READY, v.status)
        assertEquals(ids(11..20), v.ids())
        assertEquals(listOf(2, 4, 11, 20, 40), listOf(v.page, v.pages, v.from, v.to, v.total))
        t.fromQuery("?page=2&sort=id") // the same state in another order, as an address can be
        assertEquals(10, t.settled().rows.size)
        assertEquals(emptyList(), s.calls)
        t.goToPage(3)
        assertEquals("21", t.settled().rows[0].id)
        assertEquals(listOf("sort=id&page=3"), s.calls)
        assertFailsWith<IllegalArgumentException> { s.table(printed = ServerAnswer(emptyList(), -1, 1, 10)) }
        assertFailsWith<IllegalArgumentException> { Table(Spec.people, LocalRows(Spec.rows), answer = answer("")) }
    }

    @Test fun heldPagesAreNotAskedAgain() = run { s ->
        val t = s.table("sort=id", printed = answer("sort=id"))
        t.setPagingMode(PagingMode.MORE)
        assertEquals(Status.READY, t.view().status)
        assertEquals(emptyList(), s.calls)
        t.loadMore()
        assertEquals(ids(1..20), t.settled().ids())
        t.setPagingMode(PagingMode.PAGES) // back to pages: page 2 is held
        val p = t.settled()
        assertEquals(listOf(2, 11, 20), listOf(p.page, p.from, p.to))
        assertEquals(listOf("sort=id&page=2"), s.calls)
    }

    @Test fun morePagingOverALaterPageAsksForThePagesBeforeIt() = run { s ->
        val t = s.table("sort=id&page=3", printed = answer("sort=id&page=3"))
        t.setPagingMode(PagingMode.MORE)
        val v = t.settled()
        assertEquals(listOf("sort=id", "sort=id&page=2"), s.calls.take(2))
        assertEquals(ids(1..30), v.ids())
    }

    @Test fun goingBackToAHeldPageDropsTheRunningLoad() = run({ 30 }) { s ->
        val t = s.table("sort=id", printed = answer("sort=id"))
        t.goToPage(2)
        assertEquals(Status.LOADING, t.view().status)
        delay(1)
        t.goToPage(1)
        assertEquals(Status.READY, t.settled().status)
        delay(50)
        assertEquals(1 to "1", t.view().page to t.view().rows[0].id)
        assertEquals(emptyList(), s.finished)
        assertNull(t.view().error)
    }
}
