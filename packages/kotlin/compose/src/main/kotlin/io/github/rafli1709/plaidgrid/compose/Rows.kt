// SPDX-License-Identifier: MIT
// The rows, as cards and as a table, and what stands in their place while there are none.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TriStateCheckbox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.CollectionInfo
import androidx.compose.ui.semantics.CollectionItemInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.collectionInfo
import androidx.compose.ui.semantics.collectionItemInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.rafli1709.plaidgrid.Align
import io.github.rafli1709.plaidgrid.Cell
import io.github.rafli1709.plaidgrid.Header
import io.github.rafli1709.plaidgrid.Kind
import io.github.rafli1709.plaidgrid.PageSelection
import io.github.rafli1709.plaidgrid.PagingMode
import io.github.rafli1709.plaidgrid.RowView
import io.github.rafli1709.plaidgrid.Status

@Composable
internal fun IconPress(icon: ImageVector, name: String, enabled: Boolean = true, onClick: () -> Unit) {
    IconButton(onClick, enabled = enabled) { Icon(icon, name) }
}

@Composable
private fun <Row> RowCheck(look: Look<Row>, row: RowView<Row>) {
    Checkbox(row.selected, { if (it) look.table.select(listOf(row.id)) else look.table.unselect(listOf(row.id)) }, Modifier.semantics { contentDescription = look.texts.selectRow(look.name(row)) })
}

/** No rows, or a load that failed. Null when the rows speak for themselves. */
@Composable
private fun <Row> Notice(look: Look<Row>) {
    val view = look.state.view
    if (view.status == Status.ERROR) {
        Row(Modifier.fillMaxWidth().padding(16.dp).semantics { liveRegion = LiveRegionMode.Assertive }, Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            Text(look.texts.error, color = MaterialTheme.colorScheme.error)
            TextButton({ look.table.refresh() }) { Text(look.texts.retry) }
        }
    } else if (view.rows.isEmpty()) {
        Text(
            if (view.status == Status.LOADING) look.texts.loading else look.texts.empty,
            Modifier.fillMaxWidth().padding(32.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center,
        )
    }
}

/** A list that starts again from the top when the search, a filter, the order or the page changes, but not when rows are added. */
@Composable
private fun <Row> rememberTop(look: Look<Row>): LazyListState {
    val view = look.state.view
    val list = rememberLazyListState()
    val shown = listOf(view.search, view.filters, view.sort, if (view.paging == PagingMode.PAGES) view.page to view.perPage else null)
    var seen by remember { mutableStateOf(shown) }
    LaunchedEffect(shown) {
        if (shown != seen) list.requestScrollToItem(0)
        seen = shown
    }
    return list
}

// ----- cards -----

@Composable
internal fun <Row> Cards(look: Look<Row>, modifier: Modifier) {
    val view = look.state.view
    // Old rows stay while a load runs, dimmed.
    LazyColumn(
        modifier.fillMaxWidth().testTag("cards").semantics { collectionInfo = CollectionInfo(view.total, 1) }, rememberTop(look),
        contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        itemsIndexed(view.rows, key = { i, row -> row.id.ifEmpty { "row $i" } }) { i, row ->
            Card(look, row, Modifier.alpha(if (view.status == Status.LOADING) 0.6f else 1f).semantics { collectionItemInfo = CollectionItemInfo(i, 1, 0, 1) })
        }
        // Another key while there are no rows: a list keeps the item it stands at, and would stay under the rows that come.
        item(key = if (view.rows.isEmpty()) "none" else "end") {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Notice(look)
                if (view.rows.isNotEmpty()) {
                    if (view.page < view.pages) OutlinedButton({ look.table.loadMore() }, enabled = view.status != Status.LOADING) { Text(look.texts.showMore) }
                    Text(look.texts.shownOf(look.number(view.rows.size), look.number(view.total)), Modifier.padding(8.dp).testTag("status"), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

/** A row as a card: priority 1 is the heading, 2 stands under it, 3 waits behind "More". */
@Composable
private fun <Row> Card(look: Look<Row>, row: RowView<Row>, modifier: Modifier) {
    var open by rememberSaveable { mutableStateOf(false) }
    val heading = look.heading(row)
    val rest = row.cells.filter { it !== heading && it.text != "" }
    var free = 0 // the first three without a priority are shown, the others are not
    val (shown, more) = rest.partition { c -> (look.spec.column(c.id).priority ?: if (free++ < 3) 2 else 3) < 3 }
    val click = look.onRowClick
    OutlinedCard(modifier.fillMaxWidth().testTag("row:" + row.id)) {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f).then(if (click == null) Modifier else Modifier.clickable { click(row) }).padding(16.dp), Arrangement.spacedBy(6.dp)) {
                if (heading != null) {
                    Box(Modifier.semantics { heading() }) {
                        ProvideTextStyle(MaterialTheme.typography.titleMedium) { if (heading.text == "") Text(row.id) else look.Content(heading, row) }
                    }
                }
                for (c in shown) Labelled(look, c, row)
                if (open) for (c in more) Labelled(look, c, row)
            }
            val editable = look.state.view.headers.filter { look.mayEdit(it, row) }.map { it.column }
            if (editable.isNotEmpty()) IconPress(Icons.edit, look.texts.editRow(look.name(row))) { look.edit(row, editable, true) }
            if (look.selectable) RowCheck(look, row)
        }
        if (more.isNotEmpty()) {
            TextButton({ open = !open }, Modifier.padding(start = 4.dp, bottom = 4.dp).semantics { contentDescription = look.texts.more + ": " + look.name(row) }) {
                Text(look.texts.more)
                Icon(if (open) Icons.collapse else Icons.expand, null)
            }
        }
    }
}

@Composable
private fun <Row> Labelled(look: Look<Row>, cell: Cell, row: RowView<Row>) {
    Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { }, Arrangement.spacedBy(12.dp)) {
        Text(look.spec.column(cell.id).title, Modifier.weight(0.4f), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
        Box(Modifier.weight(0.6f)) { ProvideTextStyle(MaterialTheme.typography.bodyMedium) { look.Content(cell, row) } }
    }
}

// ----- the table -----

private val CHECK = 56.dp
private val PENCIL = 36.dp

private fun widthOf(h: Header): Dp = h.width?.dp ?: when (h.column.kind) {
    Kind.TEXT -> 180.dp
    Kind.INT -> 96.dp
    Kind.DECIMAL -> 160.dp
    Kind.DATE -> 136.dp
    Kind.BOOL -> 96.dp
}

/** Rows and columns with a header that stays. Wider than the screen, it scrolls sideways. */
@Composable
internal fun <Row> Grid(look: Look<Row>, modifier: Modifier, room: Dp) {
    val view = look.state.view
    // An editable column has room for its pencil.
    val wanted = view.headers.map { h -> widthOf(h) + if (look.editing && h.editable && h.width == null) PENCIL else 0.dp }
    val taken = wanted.fold(if (look.selectable) CHECK else 0.dp) { a, b -> a + b }
    // Room that is left goes to the columns without a width of their own.
    val stretch = if (taken >= room) 0.dp else (room - taken) / maxOf(1, view.headers.count { it.width == null })
    val widths = view.headers.mapIndexed { i, h -> if (h.width == null) wanted[i] + stretch else wanted[i] }
    val whole = widths.fold(if (look.selectable) CHECK else 0.dp) { a, b -> a + b }
    Box(modifier.fillMaxWidth().horizontalScroll(rememberScrollState())) {
        LazyColumn(Modifier.width(maxOf(whole, room)).testTag("table").semantics { collectionInfo = CollectionInfo(view.total, view.headers.size) }, rememberTop(look)) {
            stickyHeader(key = "head") {
                Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceContainer), verticalAlignment = Alignment.CenterVertically) {
                    if (look.selectable) {
                        val page = view.selection.page
                        TriStateCheckbox(
                            when (page) {
                                PageSelection.ALL -> ToggleableState.On
                                PageSelection.SOME -> ToggleableState.Indeterminate
                                PageSelection.NONE -> ToggleableState.Off
                            },
                            { if (page == PageSelection.ALL) look.table.unselect(view.rows.map { it.id }) else look.table.selectPage() },
                            Modifier.width(CHECK).semantics { contentDescription = look.texts.selectPage }, enabled = view.rows.isNotEmpty(),
                        )
                    }
                    view.headers.forEachIndexed { i, h -> Head(look, h, Modifier.width(widths[i])) }
                }
            }
            itemsIndexed(view.rows, key = { i, row -> row.id.ifEmpty { "row $i" } }) { i, row ->
                // A tap beside an open field is no tap on the row.
                val click = look.onRowClick.takeIf { look.edits.editor?.id != row.id }
                Row(
                    Modifier.fillMaxWidth().testTag("row:" + row.id).alpha(if (view.status == Status.LOADING) 0.6f else 1f)
                        .background(if (row.selected) MaterialTheme.colorScheme.secondaryContainer else Color.Transparent)
                        .then(if (click == null) Modifier else Modifier.clickable { click(row) }).semantics { collectionItemInfo = CollectionItemInfo(i, 1, 0, view.headers.size) }
                        .heightIn(min = 52.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (look.selectable) Box(Modifier.width(CHECK), Alignment.Center) { RowCheck(look, row) }
                    // By its column, so that an open field keeps the focus when columns move or hide.
                    row.cells.forEachIndexed { n, c -> key(c.id) { GridCell(look, row, c, view.headers[n], widths[n]) } }
                }
                HorizontalDivider()
            }
            item(key = if (view.rows.isEmpty()) "none" else "end") { Box(Modifier.width(room)) { Notice(look) } }
        }
    }
}

/** A cell with its pencil, or the field it turned into. */
@Composable
private fun <Row> GridCell(look: Look<Row>, row: RowView<Row>, cell: Cell, h: Header, width: Dp) {
    val e = look.edits.editor
    if (e != null && !e.sheet && e.id == row.id && e.fields.single().column.id == cell.id) return CellEditor(look, e, Modifier.width(width).padding(horizontal = 8.dp, vertical = 4.dp))
    val may = look.mayEdit(h, row)
    val end = h.column.align == Align.END
    val edit = { look.edit(row, listOf(h.column), false) }
    // With rows that open on a tap, a double tap would open the row first.
    val twice = if (may && look.onRowClick == null) Modifier.pointerInput(row) { detectTapGestures(onDoubleTap = { edit() }) } else Modifier
    Row(Modifier.width(width).then(twice), verticalAlignment = Alignment.CenterVertically) {
        // In a column of numbers the pencil goes to the other side, so that the values stay in line with their header.
        if (may && end) IconPress(Icons.edit, look.texts.edit(h.title, look.name(row)), onClick = edit)
        Box(Modifier.weight(1f).padding(start = if (may && end) 0.dp else 12.dp, top = 8.dp, end = if (may && !end) 0.dp else 12.dp, bottom = 8.dp), alignmentOf(h.column.align)) { look.Content(cell, row) }
        if (may && !end) IconPress(Icons.edit, look.texts.edit(h.title, look.name(row)), onClick = edit)
    }
}

private fun alignmentOf(align: Align): Alignment = when (align) {
    Align.START -> Alignment.CenterStart
    Align.CENTER -> Alignment.Center
    Align.END -> Alignment.CenterEnd
}

/** A tap sorts by the column: up, down, then the default again. A long press adds it to the columns that sort already. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun <Row> Head(look: Look<Row>, h: Header, modifier: Modifier) {
    val texts = look.texts
    val said = h.desc?.let { (if (it) texts.sortedDescending else texts.sortedAscending) + if (h.sortIndex!! > 1) ", " + texts.sortOrder(h.sortIndex!!) else "" }
    Row(
        modifier.then(if (h.column.sortable) Modifier.combinedClickable(onLongClick = { look.table.sortBy(h.id, add = true) }, onClick = { look.table.sortBy(h.id) }) else Modifier)
            .semantics(mergeDescendants = true) {
                heading()
                if (said != null) stateDescription = said
            }.testTag("head:" + h.id).heightIn(min = 48.dp).padding(horizontal = 12.dp),
        horizontalArrangement = when (h.column.align) {
            Align.START -> Arrangement.Start
            Align.CENTER -> Arrangement.Center
            Align.END -> Arrangement.End
        },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(h.title, Modifier.weight(1f, fill = false), fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
        if (h.desc != null) Icon(if (h.desc!!) Icons.down else Icons.up, null, Modifier.padding(start = 4.dp).size(16.dp))
        if (h.sortIndex != null && look.state.view.sort.size > 1) Text(h.sortIndex.toString(), style = MaterialTheme.typography.labelSmall)
    }
}
