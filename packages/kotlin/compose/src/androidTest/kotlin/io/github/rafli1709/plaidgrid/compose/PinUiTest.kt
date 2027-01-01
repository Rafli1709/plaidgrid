// SPDX-License-Identifier: MIT
// Pinned columns as a person meets them: in a table that scrolls sideways, and by their pins in the Columns sheet.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.requestFocus
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpRect
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import io.github.rafli1709.plaidgrid.Pin
import io.github.rafli1709.plaidgrid.defineTable
import java.util.Locale
import kotlin.math.abs
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import org.junit.Rule
import org.junit.Test

class PinUiTest {
    @get:Rule val rule = createComposeRule()

    /**
     * 400 dp of room, of which the check boxes (56) and the name (100) take the start and the total (100) the end. Between them 144 dp are
     * left, and the other columns are 660 wide.
     */
    private val wide = defineTable(
        """{"v":1,"rowId":"id","columns":[
          {"id":"id","title":"Id","kind":"int","width":60},
          {"id":"name","title":"Name","kind":"text","width":100,"editable":true,"priority":1,"pin":"start"},
          {"id":"a","title":"A","kind":"text","width":120,"editable":true},
          {"id":"b","title":"B","kind":"decimal","width":120,"editable":true},
          {"id":"c","title":"C","kind":"text","width":120,"editable":true},
          {"id":"d","title":"D","kind":"text","width":120,"editable":true},
          {"id":"e","title":"E","kind":"text","width":120,"editable":true},
          {"id":"total","title":"Total","kind":"int","width":100,"pin":"end"}]}""",
    )
    private val rows = listOf("Ann", "Budi").mapIndexed { i, name -> mapOf("id" to i + 1, "name" to name, "a" to "a$i", "b" to "$i.5", "c" to "c$i", "d" to "d$i", "e" to "e$i", "total" to 100 + i) }
    private lateinit var state: PlaidTableState<Person>

    private fun show(direction: LayoutDirection = LayoutDirection.Ltr, tester: StateRestorationTester? = null, opens: Boolean = false) {
        val content: @Composable () -> Unit = {
            state = rememberPlaidTable(wide, rows, Locale.US)
            MaterialTheme(lightColorScheme()) {
                CompositionLocalProvider(LocalLayoutDirection provides direction) {
                    PlaidTable(state, Modifier.width(400.dp).fillMaxHeight(), Locale.US, layout = TableLayout.TABLE, onRowClick = if (opens) ({ }) else null)
                }
            }
        }
        if (tester == null) rule.setContent(content) else tester.setContent(content)
    }

    private fun head(column: String) = rule.onNodeWithTag("head:$column")
    private fun named(name: String) = rule.onNodeWithContentDescription(name)
    private fun field(column: String) = rule.onNodeWithTag("edit:$column")
    private fun place(node: SemanticsNodeInteraction): DpRect = node.getUnclippedBoundsInRoot()
    private val sideways = SemanticsMatcher.keyIsDefined(SemanticsProperties.HorizontalScrollAxisRange)

    private fun scrolled(): Float = rule.onNode(sideways).fetchSemanticsNode().config[SemanticsProperties.HorizontalScrollAxisRange].value()
    private fun scroll(by: Dp) {
        val px = with(rule.density) { by.toPx() }
        rule.onNode(sideways).performSemanticsAction(SemanticsActions.ScrollBy) { it(px, 0f) }
        rule.waitForIdle()
    }

    private fun near(want: Dp, got: Dp, what: String) = assertTrue(abs(want.value - got.value) < 1.5f, "$what: $got and not $want")
    private fun order() = rule.runOnIdle { state.view.headers.map { it.id } }

    private fun pinnedCellsStay(direction: LayoutDirection) {
        show(direction)
        val start = listOf(head("name"), named("Select all rows on this page"), named("Select Ann"), named("Edit Name of Ann"))
        val end = listOf(head("total"))
        val others = listOf(head("a"), named("Edit A of Ann"))
        val before = (start + end).map { place(it).left }
        val moving = others.map { place(it).left }
        scroll(90.dp)
        (start + end).forEachIndexed { i, node -> near(before[i], place(node).left, "pinned cell $i") }
        others.forEachIndexed { i, node -> near(if (direction == LayoutDirection.Ltr) moving[i] - 90.dp else moving[i] + 90.dp, place(node).left, "other cell $i") }
        scroll(5000.dp) // to the other side
        (start + end).forEachIndexed { i, node -> near(before[i], place(node).left, "pinned cell $i") }
        if (direction == LayoutDirection.Ltr) near(place(head("total")).left, place(head("e")).right, "the last column") else near(place(head("total")).right, place(head("e")).left, "the last column")
    }

    @Test fun pinnedCellsStayWhileTheOthersScroll() = pinnedCellsStay(LayoutDirection.Ltr)

    @Test fun theSameFromRightToLeft() {
        pinnedCellsStay(LayoutDirection.Rtl)
        assertTrue(place(head("name")).left > place(head("total")).right, "the start is on the right")
    }

    @Test fun aFingerOnAPinnedColumnScrollsTheTableToo() {
        show()
        head("name").performTouchInput { swipe(center, center - Offset(300f, 0f)) }
        rule.waitForIdle()
        assertTrue(scrolled() > 0f)
    }

    @Test fun aTapOnAPinnedCellIsForThatCellAndNotForTheOneBehindIt() {
        show()
        scroll(180.dp)
        near(place(named("Edit Name of Ann")).left, place(named("Edit A of Ann")).left, "one pencil behind the other")
        named("Edit Name of Ann").performClick()
        field("name").assertIsFocused()
        field("a").assertDoesNotExist()
        named("Cancel").performClick()
        // The pencil of C is behind the total, which has none.
        val pencil = place(named("Edit C of Ann"))
        val total = place(head("total"))
        assertTrue(pencil.left > total.left && pencil.right < total.right)
        rule.onNodeWithTag("row:1").performTouchInput { click(Offset(((pencil.left + pencil.right) / 2).toPx(), centerY)) }
        field("c").assertDoesNotExist()
    }

    @Test fun theCheckBoxStaysWithItsRowWhenAColumnIsPinnedAtTheStart() {
        show()
        scroll(200.dp)
        named("Select Budi").performClick()
        rule.runOnIdle { assertEquals(listOf("2"), state.table.selection().ids) }
        rule.runOnIdle { state.table.setColumnPinned("name", null) }
        assertTrue(place(named("Select Budi")).right < 0.dp, "without one it scrolls with the rest")
        near(300.dp, place(head("total")).left, "the end")
    }

    @Test fun pinsThatTakeMostOfTheRoomScrollLikeTheRest() {
        show()
        rule.runOnIdle { state.table.setColumnPinned("a", Pin.START) } // 376 of 400 dp
        assertEquals(listOf("name", "a", "id", "b", "c", "d", "e", "total"), order())
        val before = place(head("name")).left
        scroll(90.dp)
        near(before - 90.dp, place(head("name")).left, "the name")
        assertTrue(place(head("total")).left > 400.dp)
        rule.runOnIdle { state.table.setColumnPinned("a", null) }
        near(before, place(head("name")).left, "the name again")
    }

    @Test fun aScreenReaderHearsARowInTheOrderOfItsColumns() {
        show(opens = true)
        scroll(180.dp)
        val row = rule.onNodeWithTag("row:1").fetchSemanticsNode().config
        assertEquals(listOf("Ann", "1", "a0", "0.5", "c0", "d0", "e0", "100"), row.getOrNull(SemanticsProperties.Text)?.map { it.text })
    }

    @Test fun aLineStandsBesideThePinnedColumnsWhileSomethingIsBehindThem() {
        show()
        fun lines(): List<Boolean> {
            val picture = rule.onNodeWithTag("table").captureToImage().toPixelMap()
            val y = with(rule.density) { 24.dp.roundToPx() } // in the header, which has a colour of its own
            fun near(at: Dp) = with(rule.density) { at.roundToPx() }.let { x -> (x - 3..x + 3).any { picture[it, y].looksLike(lightColorScheme().outlineVariant) } }
            return listOf(near(156.dp), near(300.dp))
        }
        assertEquals(listOf(false, true), lines())
        scroll(90.dp)
        assertEquals(listOf(true, true), lines())
        scroll(5000.dp)
        assertEquals(listOf(true, false), lines())
    }

    private fun Color.looksLike(other: Color) = abs(red - other.red) + abs(green - other.green) + abs(blue - other.blue) < 0.05f

    @Test fun aFieldBesideAPinnedColumnOpensInFullView() {
        show()
        fun between(column: String) {
            rule.waitForIdle()
            val open = place(field(column).assertIsFocused())
            val hair = 1.dp // what is left over when dp become whole pixels
            assertTrue(open.left >= place(head("name")).right - hair && open.right <= place(head("total")).left + hair, "$column opens at $open")
        }
        scroll(100.dp)
        assertTrue(place(head("a")).left < place(head("name")).right) // partly behind the name
        named("Edit A of Ann").performClick()
        between("a")
        named("Cancel").performClick()
        scroll((-5000).dp)
        scroll(100.dp)
        assertTrue(place(head("b")).right > place(head("total")).left) // partly behind the total
        named("Edit B of Ann").performClick()
        between("b")
    }

    // ----- in the Columns sheet -----

    private fun listed(): List<String> = wide.columns.map { it.id }.sortedBy { place(rule.onNodeWithTag("move:$it")).top }

    private fun drag(column: String, by: Float) = rule.onNodeWithTag("move:$column").performTouchInput {
        down(center)
        moveBy(Offset(0f, if (by < 0) -viewConfiguration.touchSlop - 1 else viewConfiguration.touchSlop + 1))
        moveBy(Offset(0f, by))
        up()
    }

    @Test fun aColumnIsPinnedInTheSheetAndTheOthersMoveOnlyInTheirGroup() {
        val tester = StateRestorationTester(rule)
        show(tester = tester)
        rule.onNodeWithText("Columns").performClick()
        rule.onNodeWithTag("pin:total").assertIsOn()
        named("Pin C").assertIsOff().performClick().assertIsOn()
        assertEquals(listOf("name", "c", "id", "a", "b", "d", "e", "total"), order())
        assertEquals(order(), listed())
        // By the handle: to the edge of the group and no further.
        drag("e", -5000f)
        assertEquals(listOf("name", "c", "e", "id", "a", "b", "d", "total"), order())
        drag("e", 5000f)
        drag("name", 5000f)
        drag("total", -5000f)
        assertEquals(listOf("c", "name", "id", "a", "b", "d", "e", "total"), order())
        assertEquals(order(), listed())
        // By a screen reader's actions and by the arrow keys.
        fun actions(c: String) = rule.onNodeWithTag("move:$c").fetchSemanticsNode().config.getOrNull(SemanticsActions.CustomActions).orEmpty()
        assertEquals(listOf("Move Name up"), actions("name").map { it.label })
        assertEquals(listOf("Move Id down"), actions("id").map { it.label })
        assertEquals(emptyList(), actions("total"))
        rule.onNodeWithTag("move:id").requestFocus().performKeyInput { pressKey(Key.DirectionUp) }
        assertEquals("id", order()[2])
        rule.onNodeWithTag("move:name").requestFocus().performKeyInput { pressKey(Key.DirectionUp) }
        assertEquals(listOf("name", "c", "id"), order().take(3))
        // A pin changes the group of a column that stays at its place in the list.
        named("Pin C").performClick().assertIsOff()
        drag("c", 5000f)
        assertEquals(listOf("name", "id", "a", "b", "d", "e", "c", "total"), order())
        named("Pin Total").performClick()
        named("Pin Name").performClick()
        rule.runOnIdle { assertTrue(state.view.headers.all { it.pin == null }) }
        named("Pin Id").performClick()
        val chosen = order()
        tester.emulateSavedInstanceStateRestore() // the phone is turned
        assertEquals(chosen, order())
        rule.runOnIdle { assertEquals(listOf("id"), state.view.headers.filter { it.pin == Pin.START }.map { it.id }) }
        rule.onNodeWithTag("pin:id").assertIsOn()
    }

    @Test fun inIndonesianThePinHasItsNameToo() = assertEquals(listOf("Pin Due", "Sematkan Jatuh tempo"), listOf(Texts().pin("Due"), IndonesianTexts().pin("Jatuh tempo")))
}
