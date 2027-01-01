// SPDX-License-Identifier: MIT
// The table as a person uses it, as cards and as a table, with the 40 invented rows of the shared spec.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.requestFocus
import androidx.compose.ui.unit.dp
import io.github.rafli1709.plaidgrid.Json
import io.github.rafli1709.plaidgrid.LocalRows
import io.github.rafli1709.plaidgrid.PagingMode
import io.github.rafli1709.plaidgrid.ServerAnswer
import io.github.rafli1709.plaidgrid.SortItem
import io.github.rafli1709.plaidgrid.Table
import io.github.rafli1709.plaidgrid.defineTable
import java.io.IOException
import java.util.Locale
import kotlin.test.assertEquals
import kotlinx.coroutines.delay
import org.junit.Rule
import org.junit.Test

internal typealias Person = Map<String, Any?>

internal fun spec(path: String): String = requireNotNull(TableUiTest::class.java.classLoader!!.getResource(path)) { path }.readText()

@Suppress("UNCHECKED_CAST")
class TableUiTest {
    @get:Rule val rule = createComposeRule()

    private val people = defineTable(spec("tables/people.table.json"))
    private val rows = Json.parse(spec("data/people.json")) as List<Person>
    private lateinit var state: PlaidTableState<Person>
    private val opened = ArrayList<String>()

    private fun show(layout: TableLayout, query: String = "sort=id", locale: Locale = Locale.US, rows: List<Person> = this.rows) = rule.setContent {
        state = rememberPlaidTable(people, rows, locale, query)
        MaterialTheme {
            PlaidTable(
                state, Modifier.fillMaxSize(), locale, layout = layout, labels = mapOf("status" to mapOf("active" to "At work")),
                cells = mapOf("email" to { cell, _ -> Text("<" + cell.text + ">") }),
                actions = { TextButton({ opened.add(state.table.selection().query) }) { Text("Archive") } },
                onRowClick = { opened.add(it.id) },
            )
        }
    }

    private fun ids(): List<String> = rule.runOnIdle { state.view.rows.map { it.id } }
    private fun query(): String = rule.runOnIdle { state.table.toQuery() }
    private fun inSheet(text: String) = rule.onNode(hasText(text) and hasClickAction() and hasAnyAncestor(hasTestTag("sheet")))
    private fun reach(list: String, tag: String) = rule.onNode(hasTestTag(list) and hasScrollToNodeAction()).performScrollToNode(hasTestTag(tag))

    @Test fun rowsAreCardsOnAPhone() {
        show(TableLayout.CARDS)
        assertEquals(PagingMode.MORE, state.view.paging)
        rule.onNodeWithTag("row:1").assertExists()
        rule.onNodeWithText("Ann Lee").assertExists()
        rule.onNodeWithText("<ann.lee@example.com>", useUnmergedTree = true).assertExists()
        rule.onAllNodesWithText("Prefers email", useUnmergedTree = true).assertCountEquals(0)
        rule.onNodeWithContentDescription("More: Ann Lee").performClick()
        rule.onNodeWithText("Prefers email", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("At work", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("Ann Lee").performClick()
        assertEquals(listOf("1"), opened)
    }

    @Test fun showMoreAddsTheNextPage() {
        show(TableLayout.CARDS)
        reach("cards", "status")
        rule.onNodeWithTag("status").assertTextEquals("10 of 40")
        rule.onNodeWithText("Show more").performClick()
        assertEquals((1..20).map { it.toString() }, ids())
        reach("cards", "status")
        rule.onNodeWithTag("status").assertTextEquals("20 of 40")
    }

    @Test fun aSearchWaitsForAPause() {
        show(TableLayout.CARDS)
        rule.onNodeWithTag("search").performTextInput("ann")
        rule.mainClock.advanceTimeBy(500)
        rule.waitUntil(5000) { state.view.total == 1 }
        assertEquals(listOf("1"), ids())
        rule.onNodeWithContentDescription("Clear").performClick()
        rule.mainClock.advanceTimeBy(500)
        rule.waitUntil(5000) { state.view.total == 40 }
        rule.runOnIdle { state.table.setSearch("budi") } // from outside: the box follows
        rule.onNodeWithTag("search").assert(hasText("budi"))
    }

    @Test fun theSearchKeyPutsTheKeyboardAway() {
        show(TableLayout.CARDS)
        rule.onNodeWithTag("search").performTextInput("ann")
        rule.onNodeWithTag("search").assertIsFocused().performImeAction()
        rule.waitForIdle()
        assertEquals(1, state.view.total)
        rule.onNodeWithTag("search").assertIsNotFocused()
    }

    @Test fun theSortSheet() {
        show(TableLayout.CARDS, query = "")
        rule.onNodeWithText("Sort").performClick()
        inSheet("Age").performScrollTo().performClick()
        assertEquals("sort=age", query())
        inSheet("Descending").performScrollTo().performClick()
        assertEquals("sort=-age", query())
        inSheet("Default order").performScrollTo().performClick()
        inSheet("Done").performClick()
        assertEquals("", query())
        rule.onNodeWithTag("sheet").assertDoesNotExist()
    }

    @Test fun theFilterSheet() {
        show(TableLayout.CARDS)
        rule.onNodeWithText("Filters").performClick()
        rule.waitForIdle()
        rule.onAllNodes(hasSetTextAction() and isFocused()).assertCountEquals(0) // no keyboard over the sheet before it is asked for
        inSheet("At work").performClick()
        inSheet("sales").performScrollTo().performClick()
        rule.onNodeWithTag("filter:min_age").performScrollTo().performTextInput("x")
        assertEquals("sort=id", query()) // nothing changes until Apply
        inSheet("Apply").performClick()
        rule.onNodeWithText("This can’t be used here").assertExists()
        rule.onNodeWithTag("filter:min_age").performTextClearance()
        rule.onNodeWithTag("filter:min_age").performTextInput("30")
        inSheet("Apply").performClick()
        assertEquals("status=active&team=sales&min_age=30&sort=id", query())
        rule.onNodeWithText("Filters (3)").performClick()
        inSheet("At work").assertIsOn()
        inSheet("Reset").performClick()
        assertEquals("sort=id", query())
    }

    @Test fun theColumnSheet() {
        show(TableLayout.TABLE)
        rule.onNodeWithText("Columns").performClick()
        rule.onNodeWithTag("column:email").performClick()
        drag("name", -5000f)
        rule.runOnIdle { assertEquals(listOf("name", "id", "team"), state.view.headers.take(3).map { it.id }) }
        rule.runOnIdle { for (c in people.columns) if (c.id != "name") state.table.setColumnHidden(c.id, true) }
        rule.onNodeWithTag("column:name").assertIsNotEnabled()
    }

    /** One press on the handle of a column, held and moved by so many pixels. The first step only starts the drag. */
    private fun drag(column: String, by: Float, end: TouchInjectionScope.() -> Unit = { up() }) {
        rule.onNodeWithTag("move:$column").performScrollTo().performTouchInput {
            down(center)
            moveBy(Offset(0f, if (by < 0) -viewConfiguration.touchSlop - 1 else viewConfiguration.touchSlop + 1))
            moveBy(Offset(0f, by))
        }
        rule.waitForIdle() // a long list scrolls along now
        rule.onNodeWithTag("move:$column").performTouchInput(end)
    }

    private fun order() = rule.runOnIdle { state.table.columnOrder }

    @Test fun aColumnIsDraggedByItsHandleToAnyPlaceInOneGo() {
        show(TableLayout.TABLE)
        val ids = people.columns.map { it.id }
        rule.onNodeWithText("Columns").performClick()
        drag(ids[3], -5000f)
        assertEquals(listOf(ids[3]) + (ids - ids[3]), order())
        drag(ids[3], 5000f)
        assertEquals(ids - ids[3] + ids[3], order())
        // One row down, and back up: each past the half of the next row.
        val now = order()
        val row = rule.onNodeWithTag("move:" + now[0]).fetchSemanticsNode().size.height
        drag(now[0], row.toFloat())
        assertEquals(listOf(now[1], now[0]) + now.drop(2), order())
        drag(now[0], -row.toFloat())
        assertEquals(now, order())
        // Too short a way, or a drag the phone breaks off, changes nothing.
        drag(now[0], 4f)
        drag(now[0], 5000f) { cancel() }
        assertEquals(now, order())
    }

    @Test fun aLongListScrollsAlongWithTheDraggedColumn() {
        val ids = (0 until 40).map { "c$it" }
        val wide = defineTable(mapOf("v" to 1, "rowId" to "c0", "columns" to ids.map { mapOf("id" to it, "title" to it, "kind" to "text") }))
        lateinit var long: PlaidTableState<Person>
        rule.setContent {
            long = rememberPlaidTable(wide, listOf(ids.associateWith { it }))
            MaterialTheme { PlaidTable(long, Modifier.fillMaxSize()) }
        }
        rule.onNodeWithText("Columns").performClick()
        drag("c39", -5000f)
        rule.runOnIdle { assertEquals(listOf("c39") + ids.dropLast(1), long.table.columnOrder) }
    }

    @Test fun aScreenReaderAndTheArrowKeysMoveAColumnWithoutDragging() {
        show(TableLayout.TABLE)
        val ids = people.columns.map { it.id }
        rule.onNodeWithText("Columns").performClick()
        fun actions(c: String) = rule.onNodeWithTag("move:$c").fetchSemanticsNode().config.getOrElse(SemanticsActions.CustomActions) { emptyList() }
        assertEquals(listOf("Move Name up", "Move Name down"), actions("name").map { it.label })
        rule.runOnUiThread { actions("name").first().action() }
        assertEquals(listOf("name", "id"), order().take(2))
        assertEquals(listOf("Move Name down"), actions("name").map { it.label })
        rule.onNodeWithTag("move:name").requestFocus().performKeyInput { pressKey(Key.DirectionDown) }
        assertEquals(ids, order())
        rule.onNodeWithTag("move:name").assertIsFocused()
    }

    @Test fun headersSort() {
        show(TableLayout.TABLE, query = "")
        rule.onNodeWithTag("head:name").performClick()
        assertEquals("sort=name", query())
        rule.onNodeWithTag("head:name").assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, "sorted ascending")).performClick()
        assertEquals("sort=-name", query())
        rule.onNodeWithTag("head:id").performTouchInput { longClick() }
        assertEquals("sort=-name,id", query())
        rule.runOnIdle { assertEquals(listOf(SortItem("name", true), SortItem("id")), state.view.sort) }
        rule.onNodeWithTag("head:id").assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, "sorted ascending, sort 2"))
    }

    @Test fun thePager() {
        show(TableLayout.TABLE)
        rule.onNodeWithTag("status").assertTextEquals("1–10 of 40")
        rule.onNodeWithContentDescription("Page 3").performClick()
        rule.onNodeWithTag("status").assertTextEquals("21–30 of 40")
        rule.onNodeWithContentDescription("Next page").performClick()
        rule.onNodeWithContentDescription("Next page").assertIsNotEnabled()
        rule.onNodeWithTag("size").performClick()
        rule.onAllNodesWithText("50").assertCountEquals(0) // the definition allows 25 at most
        rule.onNodeWithText("20").performClick()
        assertEquals("sort=id&per_page=20", query())
        assertEquals(20, ids().size)
    }

    @Test fun rowsArePickedOneByOneAndAllAtOnce() {
        show(TableLayout.TABLE, query = "team=dev&sort=id&per_page=5")
        rule.onNodeWithContentDescription("Select André Silva").performClick()
        rule.onNodeWithTag("selected").assertTextEquals("1 selected")
        rule.onNodeWithContentDescription("Select all rows on this page").performClick()
        rule.onNodeWithText("Select all 11 matching rows").performClick()
        rule.onNodeWithTag("selected").assertTextEquals("All 11 matching rows are selected.")
        rule.onNodeWithContentDescription("Select André Silva").performClick()
        rule.onNodeWithTag("selected").assertTextEquals("10 selected")
        rule.onNodeWithText("Archive").performClick()
        assertEquals(listOf("team=dev"), opened.map { it.removeSuffix("&sort=id") })
        rule.onNodeWithText("Clear selection").performClick()
        rule.onNodeWithTag("selected").assertDoesNotExist()
    }

    @Test fun turningThePhoneChangesTheLayoutAndKeepsTheRest() {
        var wide by mutableStateOf(false)
        rule.setContent {
            state = rememberPlaidTable(people, rows, Locale.US, "sort=id")
            MaterialTheme { PlaidTable(state, Modifier.requiredWidth(if (wide) 900.dp else 400.dp), Locale.US) }
        }
        rule.onNodeWithTag("cards").assertExists()
        rule.runOnIdle {
            state.table.setSearch("a")
            state.table.select(listOf("1"))
            wide = true
        }
        rule.onNodeWithTag("table").assertExists()
        rule.runOnIdle { assertEquals(listOf("a", PagingMode.PAGES, 1), listOf(state.view.search, state.view.paging, state.view.selection.count)) }
    }

    @Test fun otherRowsShowWithTheSameSearch() {
        var now by mutableStateOf(rows)
        rule.setContent {
            state = rememberPlaidTable(people, now, Locale.US, "team=dev&sort=id")
            MaterialTheme { PlaidTable(state, locale = Locale.US, layout = TableLayout.CARDS) }
        }
        assertEquals(10, ids().size)
        rule.runOnIdle { now = rows.take(4) }
        rule.waitForIdle()
        assertEquals(rows.take(4).filter { it["team"] == "dev" }.map { it["id"].toString() }, ids())
        rule.runOnIdle { now = emptyList() }
        rule.onNodeWithText("No matching rows").assertExists()
    }

    @Test fun aServersRowsLoadFailAndLoadAgain() {
        var fail = true
        rule.setContent {
            state = rememberPlaidTable(people, Locale.US, "sort=id") { query ->
                delay(50)
                if (fail) throw IOException("no network")
                val v = Table(people, LocalRows(rows), Locale.US, query).view()
                ServerAnswer(v.rows.map { it.row }, v.total, v.page, v.perPage)
            }
            MaterialTheme { PlaidTable(state, locale = Locale.US, layout = TableLayout.CARDS) }
        }
        fun until(text: String) = rule.waitUntil(5000) { rule.onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty() }
        until("The rows could not be loaded.")
        fail = false
        rule.onNodeWithText("Try again").performClick()
        until("Ann Lee")
        reach("cards", "status")
        rule.onNodeWithText("Show more").performClick()
        rule.waitUntil(5000) { state.view.rows.size == 20 }
    }

    @Test fun inIndonesian() {
        show(TableLayout.CARDS, locale = Locale.forLanguageTag("id-ID"))
        reach("cards", "status")
        rule.onNodeWithText("Tampilkan lagi").assertExists()
        rule.onNodeWithTag("status").assertTextEquals("10 dari 40")
        rule.onNodeWithText("Kolom").performClick()
        inSheet("Selesai").performClick()
    }
}
