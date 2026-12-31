// SPDX-License-Identifier: MIT
// Editing as a person does it: a pencil in each cell of the table, and a sheet with a card's fields on a phone.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.click
import androidx.compose.ui.test.doubleClick
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import io.github.rafli1709.plaidgrid.Change
import io.github.rafli1709.plaidgrid.Json
import io.github.rafli1709.plaidgrid.ServerAnswer
import io.github.rafli1709.plaidgrid.TableSpec
import io.github.rafli1709.plaidgrid.defineTable
import java.util.Locale
import kotlin.test.assertEquals
import kotlinx.coroutines.CompletableDeferred
import org.junit.Rule
import org.junit.Test

@Suppress("UNCHECKED_CAST")
class EditUiTest {
    @get:Rule val rule = createComposeRule()

    private val people = defineTable(spec("tables/people.table.json"))
    private val rows = Json.parse(spec("data/people.json")) as List<Person>
    private lateinit var state: PlaidTableState<Person>
    private val saved = ArrayList<Change<Person>>()
    private val stored = ArrayList<Change<Person>>()
    private val opened = ArrayList<String>()

    /** Shows only [columns], so that all of them are on the screen; none given is every column. */
    private fun show(
        layout: TableLayout, vararg columns: String, locale: Locale = Locale.US, spec: TableSpec = people, rows: List<Person> = this.rows, editing: Boolean = true,
        canEdit: ((Person, String) -> Boolean)? = null, opens: Boolean = false, save: (suspend (Change<Person>) -> Any?)? = { saved.add(it) },
    ) {
        rule.setContent {
            state = rememberPlaidTable(spec, rows, locale, "sort=id", save = save)
            MaterialTheme {
                PlaidTable(
                    state, Modifier.fillMaxSize(), locale, labels = mapOf("team" to mapOf("support" to "Helpdesk")), selectable = false,
                    onRowClick = if (opens) ({ opened.add(it.id) }) else null, layout = layout, editing = editing, canEdit = canEdit, onEdit = { stored.add(it) },
                )
            }
        }
        if (columns.isNotEmpty()) rule.runOnIdle { for (c in spec.columns) state.table.setColumnHidden(c.id, c.id !in columns) }
    }

    private fun pencil(name: String) = rule.onNodeWithContentDescription(name)
    private fun pencils() = rule.onAllNodes(hasContentDescription("Edit ", substring = true) and hasClickAction())
    private fun field(column: String) = rule.onNodeWithTag("edit:$column")
    private fun choice(text: String) = rule.onNode(hasText(text) and hasClickAction() and hasAnyAncestor(hasTestTag("choices")))
    private fun value(column: String, id: String = "1"): Any? = rule.runOnIdle { state.view.rows.first { it.id == id }.row[column] }
    private fun noKeyboard() = rule.onAllNodes(hasSetTextAction() and isFocused()).assertCountEquals(0)

    // ----- in the table -----

    @Test fun eachEditableCellHasAPencilNamedAfterItsColumnAndRow() {
        show(TableLayout.TABLE, "name", "city")
        pencil("Edit Name of Ann Lee").assertExists()
        pencil("Edit City of Ann Lee").assertDoesNotExist()
        rule.runOnIdle { state.table.setPageSize(1) }
        pencils().assertCountEquals(1)
    }

    @Test fun withEditingOffThereAreNone() {
        show(TableLayout.TABLE, "name", editing = false)
        pencils().assertCountEquals(0)
    }

    @Test fun serverRowsWithoutSaveHaveNone() {
        rule.setContent {
            state = rememberPlaidTable(people, Locale.US) { ServerAnswer(rows.take(3), 3, 1, 10) }
            MaterialTheme { PlaidTable(state, locale = Locale.US, layout = TableLayout.CARDS) }
        }
        rule.onNodeWithText("Ann Lee").assertExists()
        pencils().assertCountEquals(0)
    }

    @Test fun thePencilTurnsTheCellIntoAFieldAndTheKeyboardsDoneSavesIt() {
        show(TableLayout.TABLE, "name", "age")
        pencil("Edit Age of Ann Lee").performClick()
        field("age").assertIsFocused().assertTextContains("30")
        pencil("Edit Age of Ann Lee").assertDoesNotExist()
        field("age").performTextReplacement("31")
        field("age").performImeAction()
        field("age").assertDoesNotExist()
        assertEquals<Any?>(31L, value("age"))
        assertEquals<Any?>(30L, rows[0]["age"], "the caller's row is not changed")
        assertEquals(listOf(Change("1", mapOf("age" to 31L), rows[0])), saved)
        assertEquals(listOf<Any?>("1", mapOf("age" to 31L), 31L), stored.single().let { listOf(it.id, it.changes, it.row["age"]) })
        rule.onNodeWithTag("said").assertContentDescriptionEquals("Saved")
        noKeyboard() // the search box does not take the focus that the field gave up
    }

    @Test fun cancelLeavesTheValueAndAValueLeftAloneIsNotSaved() {
        show(TableLayout.TABLE, "name", "age")
        pencil("Edit Age of Ann Lee").performClick()
        field("age").performTextReplacement("99")
        rule.onNodeWithContentDescription("Cancel").performClick()
        field("age").assertDoesNotExist()
        noKeyboard()
        pencil("Edit Age of Ann Lee").performClick()
        field("age").assertTextContains("30")
        rule.onNodeWithContentDescription("Save").performClick()
        field("age").assertDoesNotExist()
        assertEquals<Any?>(30L, value("age"))
        assertEquals(0, saved.size)
    }

    @Test fun aWrongValueIsExplainedByTheFieldAndOnlyOneFieldIsOpen() {
        show(TableLayout.TABLE, "name", "age")
        pencil("Edit Age of Ann Lee").performClick()
        field("age").performTextReplacement("30.5")
        rule.onNodeWithContentDescription("Save").performClick()
        rule.onNodeWithText("Enter a whole number, such as 1250.", useUnmergedTree = true).assertExists()
        field("age").assertIsFocused()
        pencil("Edit Name of Ann Lee").performClick()
        field("age").assertDoesNotExist()
        field("name").performTextReplacement("   ")
        field("name").performImeAction()
        rule.onNodeWithText("This cannot be empty.", useUnmergedTree = true).assertExists()
        assertEquals(0, saved.size)
        assertEquals<Any?>("Ann Lee", value("name"))
    }

    @Test fun allowedValuesAndYesOrNoAreAListWithAnEmptyChoiceOnlyWhereItMayBeEmpty() {
        show(TableLayout.TABLE, "name", "team")
        pencil("Edit Team of Ann Lee").performClick()
        field("team").performClick()
        for (text in listOf("(none)", "sales", "Helpdesk", "ops", "dev")) choice(text).assertExists()
        choice("dev").performClick()
        rule.onNodeWithContentDescription("Save").performClick()
        assertEquals<Any?>("dev", value("team"))
        rule.runOnIdle { for (c in people.columns) state.table.setColumnHidden(c.id, c.id !in listOf("name", "status")) }
        pencil("Edit Status of Ann Lee").performClick()
        field("status").performClick()
        choice("away").assertExists()
        choice("(none)").assertDoesNotExist()
        choice("away").performClick()
        rule.onNodeWithContentDescription("Cancel").performClick()
        rule.runOnIdle { for (c in people.columns) state.table.setColumnHidden(c.id, c.id !in listOf("name", "remote")) }
        pencil("Edit Remote of Ann Lee").performClick()
        field("remote").performClick()
        choice("(none)").performClick()
        rule.onNodeWithContentDescription("Save").performClick()
        assertEquals(null, value("remote"))
    }

    @Test fun aDateCanBeTypedAndHasACalendar() {
        show(TableLayout.TABLE, "name", "joined")
        pencil("Edit Joined of Ann Lee").performClick()
        field("joined").assertTextContains("2026-01-15")
        rule.onNodeWithContentDescription("Choose a date: Joined").assertExists()
        field("joined").performTextReplacement("2026-02-30")
        field("joined").performImeAction()
        rule.onNodeWithText("Enter a date.", useUnmergedTree = true).assertExists()
        field("joined").performTextReplacement("2026-02-28")
        field("joined").performImeAction()
        assertEquals<Any?>("2026-02-28", value("joined"))
    }

    @Test fun numbersAreTypedAsTheLocaleWritesThem() {
        val prices = defineTable(
            """{"v":1,"rowId":"id","columns":[{"id":"id","title":"Id","kind":"int"},{"id":"name","title":"Nama","kind":"text","priority":1,"editable":true},
              {"id":"rate","title":"Tarif","kind":"decimal","format":"percent","editable":true},{"id":"price","title":"Harga","kind":"decimal","editable":true}]}""",
        )
        show(TableLayout.TABLE, "name", "rate", locale = Locale.forLanguageTag("id-ID"), spec = prices, rows = listOf(mapOf("id" to 1L, "name" to "a\nb", "rate" to "0.125", "price" to "1250.5")))
        pencil("Ubah Tarif milik a\nb").performClick()
        field("rate").assertTextContains("12,5")
        field("rate").performTextReplacement("7,25")
        field("rate").performImeAction()
        assertEquals<Any?>("0.0725", value("rate"))
        rule.runOnIdle { for (c in listOf("rate" to true, "price" to false)) state.table.setColumnHidden(c.first, c.second) }
        pencil("Ubah Harga milik a\nb").performClick()
        field("price").performTextReplacement("12.5") // a point groups thousands here, and this is no group
        rule.onNodeWithContentDescription("Simpan").performClick()
        rule.onNodeWithText("Isi angka, misalnya 12,5.", useUnmergedTree = true).assertExists()
        field("price").performTextReplacement("1.250.000,75")
        rule.onNodeWithContentDescription("Simpan").performClick()
        assertEquals<Any?>("1250000.75", value("price"))
        rule.onNodeWithTag("said").assert(hasContentDescription("Tersimpan", substring = true)) // told apart from the one before
        pencil("Ubah Nama milik a\nb").performClick()
        field("name").performTextReplacement("a\nc") // a text with line breaks keeps them
        rule.onNodeWithContentDescription("Simpan").performClick()
        assertEquals<Any?>("a\nc", value("name"))
    }

    @Test fun canEditTakesPencilsAwayAndASaveThatRefusesShowsItsOwnWords() {
        show(TableLayout.TABLE, "name", "age", canEdit = { row, column -> row["id"] != 2L && column == "age" }, save = { error("Only HR may change an age.") })
        pencil("Edit Name of Ann Lee").assertDoesNotExist()
        rule.onNode(hasContentDescription("Edit Age of Budi", substring = true)).assertDoesNotExist()
        pencil("Edit Age of Ann Lee").performClick()
        field("age").performTextReplacement("31")
        field("age").performImeAction()
        rule.onNodeWithText("Only HR may change an age.", useUnmergedTree = true).assertExists()
        assertEquals<Any?>(30L, value("age"))
        field("age").assertTextContains("31") // it can be corrected and sent again
        assertEquals(0, stored.size)
    }

    @Test fun theFieldStaysThroughOtherChangesAndGoesWithItsRow() {
        show(TableLayout.TABLE, "name", "age")
        pencil("Edit Age of Ann Lee").performClick()
        field("age").performTextReplacement("44")
        rule.runOnIdle {
            state.table.select(listOf("1"))
            state.table.moveColumn("age", 0)
            state.table.setColumnHidden("city", false)
        }
        field("age").assertTextContains("44").assertIsFocused()
        rule.runOnIdle { state.table.setSearch("budi") }
        field("age").assertDoesNotExist()
        noKeyboard()
    }

    @Test fun aSearchThatTakesTheRowAwayKeepsItsKeyboard() {
        show(TableLayout.TABLE, "name", "age")
        pencil("Edit Age of Ann Lee").performClick()
        rule.onNodeWithTag("search").performClick()
        rule.onNodeWithTag("search").performTextReplacement("budi")
        rule.mainClock.advanceTimeBy(500)
        rule.waitUntil(20000) { state.view.rows.none { it.id == "1" } }
        field("age").assertDoesNotExist()
        rule.onNodeWithTag("search").assertIsFocused()
    }

    @Test fun aDoubleTapOpensTheFieldUnlessATapOpensTheRow() {
        show(TableLayout.TABLE, "name", "age")
        rule.onNode(hasText("30") and hasAnyAncestor(hasTestTag("row:1"))).performTouchInput { doubleClick() }
        field("age").assertExists()
    }

    @Test fun withRowsThatOpenOnlyThePencilEditsAndTheFieldDoesNotOpenTheRow() {
        show(TableLayout.TABLE, "name", "age", opens = true)
        pencil("Edit Age of Ann Lee").performClick()
        field("age").performClick()
        assertEquals(0, opened.size)
        rule.onNodeWithContentDescription("Cancel").performClick()
        rule.onNodeWithTag("row:1").performTouchInput { click(centerLeft + Offset(20f, 0f)) }
        assertEquals(listOf("1"), opened)
    }

    // ----- on a card -----

    @Test fun aCardOpensASheetWithItsFieldsAndOnlyWhatChangedIsSaved() {
        show(TableLayout.CARDS)
        pencil("Edit Ann Lee").performClick()
        rule.waitForIdle()
        noKeyboard() // not before it is asked for
        rule.onNode(hasText("Edit Ann Lee") and hasAnyAncestor(hasTestTag("sheet"))).assertExists()
        for (column in people.columns) if (column.editable) field(column.id).assertExists() else field(column.id).assertDoesNotExist()
        field("name").performScrollTo().performTextReplacement("")
        field("score").performScrollTo().performTextReplacement("x")
        rule.onNodeWithText("Save").performClick()
        rule.onNodeWithText("Enter a number, such as 12.5.", useUnmergedTree = true).assertExists() // what cannot be read is found first
        field("score").performScrollTo().performTextReplacement("12.5")
        rule.onNodeWithText("Save").performClick()
        rule.onNodeWithText("This cannot be empty.", useUnmergedTree = true).assertExists()
        assertEquals(0, saved.size)
        field("name").performScrollTo().performTextReplacement("Anna Lee")
        rule.onNodeWithText("Save").performClick()
        rule.onNodeWithTag("sheet").assertDoesNotExist()
        assertEquals(listOf<Map<String, Any?>>(mapOf("name" to "Anna Lee", "score" to "12.5")), saved.map { it.changes })
        rule.onNodeWithText("Anna Lee").assertExists()
        noKeyboard()
    }

    @Test fun aRefusalOfTheWholeChangeStandsAtTheTopOfTheSheet() {
        show(TableLayout.CARDS, save = { error("The server said no.") })
        pencil("Edit Ann Lee").performClick()
        field("age").performScrollTo().performTextReplacement("31")
        rule.onNodeWithText("Save").performClick()
        rule.onNodeWithText("The server said no.").assertExists()
        rule.onNodeWithText("Cancel").performClick()
        rule.onNodeWithTag("sheet").assertDoesNotExist()
        assertEquals<Any?>(30L, value("age"))
    }

    @Test fun aRefusalAfterTheSheetWasClosedIsStillShown() {
        val gate = CompletableDeferred<Unit>()
        show(TableLayout.CARDS, save = {
            gate.await()
            error("The server said no.")
        })
        pencil("Edit Ann Lee").performClick()
        field("age").performScrollTo().performTextReplacement("31")
        rule.onNodeWithText("Save").performClick()
        rule.onNodeWithText("Cancel").performClick()
        rule.onNodeWithTag("sheet").assertDoesNotExist()
        gate.complete(Unit)
        rule.onNodeWithText("The server said no.").assertExists()
        rule.onNodeWithContentDescription("Close").performClick()
        rule.onNodeWithText("The server said no.").assertDoesNotExist()
    }

    @Test fun whatWasTypedSurvivesTurningThePhone() {
        val tester = StateRestorationTester(rule)
        var wide by mutableStateOf(false)
        tester.setContent {
            state = rememberPlaidTable(people, rows, Locale.US, "sort=id", save = { saved.add(it) })
            MaterialTheme { PlaidTable(state, Modifier.requiredWidth(if (wide) 900.dp else 400.dp), Locale.US) }
        }
        pencil("Edit Ann Lee").performClick()
        field("age").performScrollTo().performTextReplacement("31")
        tester.emulateSavedInstanceStateRestore()
        field("age").performScrollTo().assertTextContains("31")
        rule.runOnIdle { wide = true }
        field("age").performScrollTo().assertTextContains("31")
        rule.onNodeWithText("Save").performClick()
        assertEquals(listOf<Map<String, Any?>>(mapOf("age" to 31L)), saved.map { it.changes })
        assertEquals<Any?>(31L, value("age"))
    }

    @Test fun inIndonesian() {
        show(TableLayout.CARDS, locale = Locale.forLanguageTag("id-ID"))
        pencil("Ubah Ann Lee").performClick()
        field("name").performScrollTo().performTextReplacement("")
        field("age").performScrollTo().performTextReplacement("x")
        rule.onNodeWithText("Simpan").performClick()
        rule.onNodeWithText("Isi bilangan bulat, misalnya 1250.", useUnmergedTree = true).assertExists()
        rule.onAllNodesWithText("Tidak boleh kosong.", useUnmergedTree = true).assertCountEquals(0)
        rule.onNodeWithText("Batal").performClick()
        rule.onNodeWithTag("sheet").assertDoesNotExist()
    }
}
