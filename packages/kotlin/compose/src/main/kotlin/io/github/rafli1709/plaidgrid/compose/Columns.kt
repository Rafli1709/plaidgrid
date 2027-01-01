// SPDX-License-Identifier: MIT
// Which columns show, and in what order: a list whose rows are dragged by a handle.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlin.math.roundToInt

/** A row being dragged. The list itself stays as it was until the row is let go: the rows only move on the screen. */
private class Drag {
    /** Where the rows rest, by their place in the list: the top and the height. */
    val rests = HashMap<Int, Pair<Float, Float>>()
    var from by mutableStateOf<Int?>(null)
    var moved by mutableFloatStateOf(0f)

    private fun top(i: Int): Float = rests[i]?.first ?: 0f
    private fun height(i: Int): Float = rests[i]?.second ?: 0f
    private fun middle(i: Int): Float = top(i) + height(i) / 2

    /** The top of the dragged row, and its bottom. */
    fun edges(from: Int): Pair<Float, Float> = (top(from) + moved).let { it to it + height(from) }

    fun by(delta: Float, count: Int) {
        val at = from ?: return
        val last = count - 1
        moved = (moved + delta).coerceIn(top(0) - top(at), maxOf(0f, top(last) + height(last) - top(at) - height(at)))
    }

    /** Where the row would land now: it takes a place once it covers half of the row there. */
    fun target(count: Int): Int {
        val at = from ?: return 0
        val (top, bottom) = edges(at)
        return (0 until at).firstOrNull { top < middle(it) } ?: (count - 1 downTo at + 1).firstOrNull { bottom > middle(it) } ?: at
    }

    /** How far another row makes way. */
    fun way(i: Int, target: Int): Float {
        val at = from ?: return 0f
        return when (i) {
            in target until at -> if (at > 0) top(at) + height(at) - top(at - 1) - height(at - 1) else 0f
            in at + 1..target -> top(at) - top(at + 1)
            else -> 0f
        }
    }
}

/** Which columns show, and in what order. The last one shown cannot be hidden. */
@Composable
internal fun <Row> ColumnSheet(look: Look<Row>, onClose: () -> Unit) {
    val table = look.table
    val texts = look.texts
    look.state.view // drawn again after every change
    val scroll = rememberScrollState()
    val drag = remember { Drag() }
    val order = table.columnOrder
    val edge = with(LocalDensity.current) { 56.dp.toPx() }
    val haptics = LocalHapticFeedback.current
    // Near the top or the bottom of a list longer than the screen, the list comes along: how far in one frame.
    fun pull(): Float {
        val (top, bottom) = drag.edges(drag.from ?: return 0f)
        val above = edge - (top - scroll.value)
        val below = bottom - scroll.value - (scroll.viewportSize - edge)
        val step = if (above > 0 && scroll.canScrollBackward) -above / 5 else if (below > 0 && scroll.canScrollForward) below / 5 else 0f
        return step.coerceIn(-edge / 2, edge / 2)
    }
    val pulling by remember(order.size, edge) { derivedStateOf { pull() != 0f } }
    LaunchedEffect(pulling) {
        while (pulling) {
            withFrameNanos { }
            drag.by(scroll.dispatchRawDelta(pull()), order.size)
        }
    }
    val target by remember(order.size) { derivedStateOf { drag.target(order.size) } }
    Sheet(texts.columns, onClose, { close -> TextButton(close) { Text(texts.done) } }, scroll) {
        val shown = order.count { !table.isColumnHidden(it) }
        order.forEachIndexed { i, id ->
            key(id) {
                val title = look.spec.column(id).title
                val on = !table.isColumnHidden(id)
                val held = drag.from == i
                val way by animateFloatAsState(if (held) 0f else drag.way(i, target))
                Row(
                    Modifier.fillMaxWidth().onPlaced { drag.rests[i] = it.positionInParent().y to it.size.height.toFloat() }
                        .zIndex(if (held) 1f else 0f)
                        // Once the row is let go the list has the new order itself, so nothing may be out of its place any more.
                        .offset { IntOffset(0, (if (drag.from == null) 0f else if (held) drag.moved else way).roundToInt()) }
                        .background(if (held) MaterialTheme.colorScheme.surfaceContainerHighest else Color.Transparent, RoundedCornerShape(8.dp))
                        // As much room before the check box as the handle has after its dots.
                        .padding(start = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Tick(title, on, Modifier.weight(1f).testTag("column:$id"), enabled = !on || shown > 1) { table.setColumnHidden(id, !it) }
                    Box(
                        Modifier.size(48.dp).testTag("move:$id")
                            .pointerInput(i, order) {
                                detectVerticalDragGestures(
                                    onDragStart = {
                                        drag.moved = 0f
                                        drag.from = i
                                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                    },
                                    onDragEnd = {
                                        val to = drag.target(order.size)
                                        drag.from = null
                                        if (to != i) table.moveColumn(id, to)
                                    },
                                    onDragCancel = { drag.from = null },
                                ) { change, by ->
                                    change.consume()
                                    drag.by(by, order.size)
                                }
                            }
                            // For those who cannot drag: a screen reader's actions, and the arrow keys.
                            .semantics {
                                contentDescription = texts.move(title)
                                customActions = listOfNotNull(
                                    if (i > 0) CustomAccessibilityAction(texts.moveUp(title)) { table.moveColumn(id, i - 1); true } else null,
                                    if (i < order.size - 1) CustomAccessibilityAction(texts.moveDown(title)) { table.moveColumn(id, i + 1); true } else null,
                                )
                            }
                            .onKeyEvent {
                                val to = if (it.key == Key.DirectionUp) i - 1 else if (it.key == Key.DirectionDown) i + 1 else return@onKeyEvent false
                                if (to !in order.indices) return@onKeyEvent false
                                if (it.type == KeyEventType.KeyDown) table.moveColumn(id, to)
                                true
                            }.focusable(),
                        Alignment.Center,
                    ) { Icon(Icons.grip, null, tint = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
            }
        }
    }
}
