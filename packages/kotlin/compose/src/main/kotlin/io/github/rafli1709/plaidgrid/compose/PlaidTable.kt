// SPDX-License-Identifier: MIT
// The table as a composable: a bar with the search, sort, filters and columns, the rows as cards on a phone or as a table where
// there is room, and what is under them.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusTarget
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.rafli1709.plaidgrid.Cell
import io.github.rafli1709.plaidgrid.Change
import io.github.rafli1709.plaidgrid.Column as TableColumn
import io.github.rafli1709.plaidgrid.Header
import io.github.rafli1709.plaidgrid.Kind
import io.github.rafli1709.plaidgrid.PageSelection
import io.github.rafli1709.plaidgrid.PagingMode
import io.github.rafli1709.plaidgrid.RowView
import io.github.rafli1709.plaidgrid.Status
import java.text.NumberFormat
import java.util.Locale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Cards on a phone and a table where there is room, or always one of them. */
public enum class TableLayout { AUTO, TABLE, CARDS }

/** What every part of the table needs to know. */
internal class Look<Row>(
    val state: PlaidTableState<Row>,
    val texts: Texts,
    val locale: Locale,
    val labels: Map<String, Map<String, String>>,
    val cells: Map<String, @Composable (Cell, RowView<Row>) -> Unit>,
    val selectable: Boolean,
    val onRowClick: ((RowView<Row>) -> Unit)?,
    val edits: Edits<Row>,
    val editing: Boolean,
    private val canEdit: ((Row, String) -> Boolean)?,
    private val onEdit: ((Change<Row>) -> Unit)?,
    private val scope: CoroutineScope,
    private val leave: () -> Unit,
) {
    val table get() = state.table
    val spec get() = state.table.spec
    private val numbers = NumberFormat.getIntegerInstance(locale)

    fun number(n: Int): String = numbers.format(n)

    /** A raw value in words: the label it was given, or yes and no. */
    fun words(column: TableColumn, raw: String, text: String = raw): String =
        labels[column.id]?.get(raw) ?: if (column.kind == Kind.BOOL) (if (raw == "true") texts.yes else if (raw == "false") texts.no else text) else text

    fun words(cell: Cell): String = words(spec.column(cell.id), cell.value?.toString().orEmpty().let { if (spec.column(cell.id).kind == Kind.BOOL) cell.text else it }, cell.text)

    /** The column that names a row: the first of priority 1 that is shown, else the first shown. */
    fun heading(row: RowView<Row>): Cell? = row.cells.find { spec.column(it.id).priority == 1 } ?: row.cells.firstOrNull()

    fun name(row: RowView<Row>): String = heading(row)?.let { words(it) }?.ifEmpty { null } ?: row.id

    fun mayEdit(column: Header, row: RowView<Row>): Boolean = editing && column.editable && canEdit?.invoke(row.row, column.id) != false

    /** Opens one cell's field, or those of a card in a sheet. */
    fun edit(row: RowView<Row>, columns: List<TableColumn>, sheet: Boolean) {
        leave() // the search box lets go
        edits.open(this, row, columns, sheet)
    }

    fun save(close: () -> Unit = ::cancel) {
        scope.launch { edits.save(texts, close, onEdit) }
    }

    fun cancel() {
        if (edits.editor?.focused == true) leave() // before its field is gone, or the search box would get the focus and the keyboard
        edits.close()
    }

    @Composable
    fun Content(cell: Cell, row: RowView<Row>, modifier: Modifier = Modifier) {
        val own = cells[cell.id]
        if (own != null) own(cell, row) else Text(words(cell), modifier)
    }
}

/**
 * A table from its definition, with search, sort, filters, columns, selection and pages. It scrolls by itself, so give it the room
 * it may take, such as Modifier.fillMaxSize(). Narrower than [cardBelow], each row is a card and "Show more" adds the next page.
 */
@Composable
public fun <Row> PlaidTable(
    state: PlaidTableState<Row>,
    modifier: Modifier = Modifier,
    locale: Locale = Locale.getDefault(),
    texts: Texts = textsFor(locale),
    /** Words for raw values, by column: mapOf("status" to mapOf("late" to "Terlambat")). */
    labels: Map<String, Map<String, String>> = emptyMap(),
    /** Your own drawing of a column's cells, in the table and on the cards. */
    cells: Map<String, @Composable (cell: Cell, row: RowView<Row>) -> Unit> = emptyMap(),
    /** A check box per row, and "Select all matching". */
    selectable: Boolean = true,
    /** What to do with the picked rows: buttons beside the count, that read state.table.selection(). */
    actions: (@Composable RowScope.() -> Unit)? = null,
    onRowClick: ((RowView<Row>) -> Unit)? = null,
    /** A pencil in each cell of the columns the definition marks editable, or on a card one for all its fields, where the table can save. */
    editing: Boolean = true,
    /** Which cells may be edited, for the screen only: your server must check who may change what. */
    canEdit: ((row: Row, column: String) -> Boolean)? = null,
    /** After a change is stored. */
    onEdit: ((change: Change<Row>) -> Unit)? = null,
    layout: TableLayout = TableLayout.AUTO,
    cardBelow: Dp = 600.dp,
    pageSizes: List<Int> = listOf(10, 20, 50, 100),
) {
    // Focus that is cleared is given by Android to the first text box, and the keyboard opens again. So it moves to the table itself,
    // which can have it only then: the Tab key does not stop there.
    val parking = remember { FocusRequester() }
    var parked by remember { mutableStateOf(false) }
    val leave = {
        parked = true
        parking.requestFocus()
        Unit
    }
    val open = rememberSaveable(state, saver = Editor.saver(state.table.spec)) { mutableStateOf(null) }
    val edits = remember(state, open) { Edits(state, open) }
    val look = Look(state, texts, locale, labels, cells, selectable, onRowClick, edits, editing, canEdit, onEdit, rememberCoroutineScope(), leave)
    BoxWithConstraints(modifier) {
        val cards = if (layout == TableLayout.AUTO) maxWidth < cardBelow else layout == TableLayout.CARDS
        LaunchedEffect(state, cards) { state.table.setPagingMode(if (cards) PagingMode.MORE else PagingMode.PAGES) }
        Column(Modifier.focusRequester(parking).onFocusChanged { if (it.hasFocus && !it.isFocused) parked = false }.focusProperties { canFocus = parked }.focusTarget()) {
            Bar(look, cards, leave)
            if (selectable) SelectionBar(look, cards, actions)
            if (edits.refused != "") Refused(edits.refused, texts) { edits.refused = "" }
            // Always there, so that nothing jumps when a load starts. It also carries what a screen reader says after a save.
            Box(
                Modifier.fillMaxWidth().height(2.dp).testTag("said").semantics {
                    liveRegion = LiveRegionMode.Polite
                    contentDescription = edits.said
                },
            ) { if (state.view.status == Status.LOADING) LinearProgressIndicator(Modifier.fillMaxSize()) }
            edits.editor?.let { e ->
                // A cell's field that was open when the phone was turned goes on in a sheet, so that nothing typed is lost.
                if (e.sheet || cards) EditSheet(look, e) else CloseWhenGone(look, e)
            }
            if (cards) Cards(look, Modifier.weight(1f, fill = false))
            else {
                Grid(look, Modifier.weight(1f, fill = false), this@BoxWithConstraints.maxWidth)
                Pager(look, pageSizes)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun <Row> Bar(look: Look<Row>, cards: Boolean, leave: () -> Unit) {
    val table = look.table
    val view = look.state.view
    val texts = look.texts
    var sheet by rememberSaveable { mutableStateOf("") }
    fun open(name: String) {
        leave() // the search box lets go, and its keyboard goes
        sheet = name
    }
    if (look.spec.search != null) SearchBox(look, leave)
    FlowRow(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalArrangement = Arrangement.Center) {
        if (look.spec.columns.any { it.sortable }) BarButton(Icons.sort, texts.sort) { open("sort") }
        if (look.spec.filters.isNotEmpty()) BarButton(Icons.filter, if (view.filters.isEmpty()) texts.filters else texts.filtersOn(view.filters.size)) { open("filters") }
        BarButton(Icons.columns, texts.columns) { open("columns") }
        if (cards && look.selectable && view.rows.isNotEmpty() && view.selection.page != PageSelection.ALL) TextButton({ table.selectPage() }) { Text(texts.selectShown) }
    }
    when (sheet) {
        "sort" -> SortSheet(look) { sheet = "" }
        "filters" -> FilterSheet(look) { sheet = "" }
        "columns" -> ColumnSheet(look) { sheet = "" }
    }
}

@Composable
private fun BarButton(icon: ImageVector, text: String, onClick: () -> Unit) {
    TextButton(onClick) {
        Icon(icon, null, Modifier.padding(end = 6.dp).size(20.dp))
        Text(text)
    }
}

/** Searches a moment after typing stops, or at once on the keyboard's search key. */
@Composable
private fun <Row> SearchBox(look: Look<Row>, leave: () -> Unit) {
    val table = look.table
    val search = look.state.view.search
    var text by rememberSaveable(look.state) { mutableStateOf(search) }
    // Set from outside (a restored state, a cleared search): show that.
    var sent by remember(look.state) { mutableStateOf(search) }
    if (search != sent) {
        sent = search
        text = search
    }
    fun send() {
        table.setSearch(text)
        // The core trims it, and leaves out a text that is too long: neither changes what stands in the box.
        sent = table.view().search
    }
    LaunchedEffect(text) {
        if (text.trim() == sent) return@LaunchedEffect
        delay(250)
        send()
    }
    OutlinedTextField(
        text, { text = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).testTag("search"),
        label = { Text(look.texts.search) }, leadingIcon = { Icon(Icons.search, null) },
        trailingIcon = if (text == "") null else ({ IconPress(Icons.close, look.texts.clear) { text = "" } }),
        isError = look.state.view.problems.any { it.param == look.spec.search?.name },
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search), singleLine = true,
        keyboardActions = KeyboardActions {
            send()
            leave()
        },
    )
}

/** How many rows are picked, and what can be done with them. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun <Row> SelectionBar(look: Look<Row>, cards: Boolean, actions: (@Composable RowScope.() -> Unit)?) {
    val view = look.state.view
    val s = view.selection
    if (s.count == 0 && !s.allMatching) return
    Surface(Modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.secondaryContainer) {
        FlowRow(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.Center, itemVerticalAlignment = Alignment.CenterVertically) {
            Text(
                if (s.allMatching && s.count == view.total) look.texts.allSelected(look.number(view.total)) else look.texts.selected(look.number(s.count)),
                Modifier.padding(end = 8.dp).semantics { liveRegion = LiveRegionMode.Polite }.testTag("selected"),
            )
            if (!s.allMatching && s.page == PageSelection.ALL && view.total > s.count) TextButton({ look.table.selectAllMatching() }) { Text(look.texts.selectAllMatching(look.number(view.total))) }
            TextButton({ look.table.clearSelection() }) { Text(look.texts.clearSelection) }
            if (actions != null) Row(verticalAlignment = Alignment.CenterVertically, content = actions)
        }
    }
}
