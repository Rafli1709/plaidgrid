// SPDX-License-Identifier: MIT
// Pinned columns: they stay at the start or the end while the other columns scroll sideways between them. The list stays one list and a
// row one row: with pinned columns the list stands still, and only the part of a line between them moves, behind a window of its own.
// So nothing lies under a pinned cell that could show through it, be tapped or be read out.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.requireDensity
import androidx.compose.ui.node.requireLayoutCoordinates
import androidx.compose.ui.node.requireLayoutDirection
import androidx.compose.ui.relocation.BringIntoViewModifierNode
import androidx.compose.ui.relocation.bringIntoView
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import io.github.rafli1709.plaidgrid.Header
import io.github.rafli1709.plaidgrid.Pin

/** How many of the columns are pinned at each side, where the core has put them already, and whether they stay in place. */
internal class Pins(headers: List<Header>, widths: List<Dp>, check: Dp, private val room: Dp) {
    val ids = headers.map { it.id }
    val starts = headers.count { it.pin == Pin.START }
    val ends = headers.count { it.pin == Pin.END }

    /** What they take of the room. The check boxes go with the columns at the start, so that a row's box stays with it. */
    val start = if (starts == 0) 0.dp else widths.take(starts).fold(check) { a, b -> a + b }
    val end = widths.takeLast(ends).fold(0.dp) { a, b -> a + b }
    val whole = widths.fold(check) { a, b -> a + b }

    /** When they would take most of the room they scroll like the rest, as on the web. */
    val stay = starts + ends > 0 && whole > room && start + end <= room * 0.75f

    /** For the list: as wide as its columns, so that it scrolls. With columns that stay, it takes only the room there is and stands still in it. */
    fun list(scroll: ScrollState): Modifier =
        if (stay) Modifier.width(whole).wrapContentWidth(Alignment.Start).offset { IntOffset(scroll.value, 0) }.width(room) else Modifier.width(maxOf(whole, room))

    /** For what scrolls: a thin line beside the columns that stay, while something is out of sight behind them. */
    fun lines(scroll: ScrollState, color: Color): Modifier = if (!stay) Modifier else Modifier.drawWithContent {
        drawContent()
        fun line(at: Float) {
            val x = if (layoutDirection == LayoutDirection.Ltr) at else size.width - at
            drawLine(color, Offset(x, 0f), Offset(x, size.height), 1.dp.toPx())
        }
        if (starts > 0 && scroll.canScrollBackward) line(start.toPx())
        if (ends > 0 && scroll.canScrollForward) line(size.width - end.toPx())
    }
}

/** The check box and the cells of one line, the header's or a row's. [cell] gets the place of its column. */
@Composable
internal fun Line(pins: Pins, scroll: ScrollState, modifier: Modifier, check: @Composable () -> Unit, cell: @Composable (Int) -> Unit) {
    // By its column, so that an open field keeps the focus when columns move or hide.
    @Composable
    fun cells(from: Int, until: Int) {
        for (i in from until until) key(pins.ids[i]) { cell(i) }
    }
    val window = if (!pins.stay) Modifier else Modifier.clipToBounds().then(Between(pins.start, pins.end)).wrapContentWidth(Alignment.Start, unbounded = true).offset { IntOffset(-scroll.value, 0) }
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        if (pins.starts > 0) check()
        cells(0, pins.starts)
        Row((if (pins.stay) Modifier.weight(1f) else Modifier).then(window), verticalAlignment = Alignment.CenterVertically) {
            if (pins.starts == 0) check()
            cells(pins.starts, pins.ids.size - pins.ends)
        }
        cells(pins.ids.size - pins.ends, pins.ids.size)
    }
}

/**
 * What gets the focus is brought into view by what scrolls, which does not know that the columns at its sides cover a part of it. So this
 * asks for a place that is wider by what they take: then a field opens beside a pinned column and not behind it.
 */
private data class Between(val start: Dp, val end: Dp) : ModifierNodeElement<BetweenNode>() {
    override fun create() = BetweenNode(start, end)
    override fun update(node: BetweenNode) {
        node.start = start
        node.end = end
    }
}

private class BetweenNode(var start: Dp, var end: Dp) : Modifier.Node(), BringIntoViewModifierNode {
    override suspend fun bringIntoView(childCoordinates: LayoutCoordinates, boundsProvider: () -> Rect?) = bringIntoView {
        if (!isAttached || !childCoordinates.isAttached) return@bringIntoView null
        val place = boundsProvider()?.translate(requireLayoutCoordinates().localPositionOf(childCoordinates, Offset.Zero)) ?: return@bringIntoView null
        val (left, right) = if (requireLayoutDirection() == LayoutDirection.Ltr) start to end else end to start
        with(requireDensity()) { Rect(place.left - left.toPx(), place.top, place.right + right.toPx(), place.bottom) }
    }
}
