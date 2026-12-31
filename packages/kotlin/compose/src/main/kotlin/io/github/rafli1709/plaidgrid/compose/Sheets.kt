// SPDX-License-Identifier: MIT
// The sheets behind the bar's buttons: the order, a filter form made from the definition, and which columns show.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusTarget
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.rafli1709.plaidgrid.Filter
import io.github.rafli1709.plaidgrid.Kind
import io.github.rafli1709.plaidgrid.Op
import io.github.rafli1709.plaidgrid.SortItem
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import kotlinx.coroutines.launch

/**
 * For a sheet with text boxes. Android 8 gives the focus of a new window to the first thing that can have it, and a text box would
 * open the keyboard over the sheet. So the sheet itself is that thing, until something in it has the focus.
 */
@Composable
internal fun Modifier.focusFirst(): Modifier {
    var first by remember { mutableStateOf(true) }
    return onFocusChanged { if (it.hasFocus && !it.isFocused) first = false }.focusProperties { canFocus = first }.focusTarget()
}

/** A sheet with a title and its buttons. [close] slides it away first. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Sheet(title: String, onClose: () -> Unit, side: @Composable (close: () -> Unit) -> Unit, content: @Composable ColumnScope.(close: () -> Unit) -> Unit) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val close: () -> Unit = { scope.launch { sheet.hide() }.invokeOnCompletion { onClose() } }
    ModalBottomSheet(onClose, sheetState = sheet) {
        Column(Modifier.imePadding().focusFirst().padding(horizontal = 24.dp).testTag("sheet")) {
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                Text(title, Modifier.weight(1f).semantics { heading() }, style = MaterialTheme.typography.titleLarge)
                side(close)
            }
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(vertical = 12.dp), Arrangement.spacedBy(8.dp)) { content(close) }
        }
    }
}

@Composable
private fun Pick(text: String, on: Boolean, onPick: () -> Unit) {
    Row(Modifier.fillMaxWidth().selectable(on, role = Role.RadioButton, onClick = onPick).heightIn(min = 48.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        RadioButton(on, null)
        Text(text)
    }
}

@Composable
private fun Tick(text: String, on: Boolean, modifier: Modifier = Modifier, enabled: Boolean = true, onChange: (Boolean) -> Unit) {
    Row(modifier.fillMaxWidth().toggleable(on, enabled, Role.Checkbox, onValueChange = onChange).heightIn(min = 48.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Checkbox(on, null, enabled = enabled)
        Text(text)
    }
}

/** One column and its direction, or the definition's own order. */
@Composable
internal fun <Row> SortSheet(look: Look<Row>, onClose: () -> Unit) {
    val texts = look.texts
    val sort = look.state.view.sort
    val default = look.spec.defaultSort
    fun apply(next: List<SortItem>) = look.table.setSort(next)
    Sheet(texts.sort, onClose, { close -> TextButton(close) { Text(texts.done) } }) {
        val now = sort.firstOrNull()
        val own = sort == default
        if (now != null && !own) {
            Row(Modifier.fillMaxWidth()) {
                for (desc in listOf(false, true)) {
                    Row(Modifier.weight(1f)) { Pick(if (desc) texts.descending else texts.ascending, now.desc == desc) { apply(listOf(SortItem(now.column, desc))) } }
                }
            }
        }
        Pick(texts.defaultOrder, own) { apply(emptyList()) }
        for (c in look.spec.columns) if (c.sortable) Pick(c.title, !own && now?.column == c.id) { apply(listOf(SortItem(c.id, now?.desc == true && !own))) }
    }
}

/** The filters of the definition as a form. Nothing changes until Apply; a value that cannot be used stays and is marked. */
@Composable
internal fun <Row> FilterSheet(look: Look<Row>, onClose: () -> Unit) {
    val texts = look.texts
    val table = look.table
    val draft = remember { mutableStateMapOf<String, List<String>>().also { it.putAll(look.state.view.filters) } }
    var wrong by remember { mutableStateOf(look.state.view.problems.map { it.param }.toSet()) }
    fun value(f: Filter): Any? {
        val given = draft[f.name].orEmpty().filter { it.isNotBlank() }
        // Several values typed into one box are a comma list, which the core reads itself.
        return if (given.isEmpty()) null else if (f.op == Op.IN && look.spec.column(f.column).allowed != null) given else given.first()
    }
    Sheet(texts.filters, onClose, { close ->
        TextButton({
            draft.clear()
            wrong = emptySet()
            table.clearFilters()
            close()
        }) { Text(texts.reset) }
        Button({
            table.setFilters(look.spec.filters.associate { it.name to value(it) })
            wrong = table.view().problems.map { it.param }.filter { p -> look.spec.filters.any { it.name == p } }.toSet()
            if (wrong.isEmpty()) close()
        }) { Text(texts.apply) }
    }) {
        for (f in look.spec.filters) FilterField(look, f, draft[f.name].orEmpty(), f.name in wrong) {
            draft[f.name] = it
            wrong = wrong - f.name
        }
    }
}

@Composable
private fun <Row> FilterField(look: Look<Row>, f: Filter, value: List<String>, wrong: Boolean, onChange: (List<String>) -> Unit) {
    val column = look.spec.column(f.column)
    val label = look.texts.filter(column.title, f.op)
    val allowed = if (column.kind == Kind.BOOL) listOf("true", "false") else column.allowed
    if (allowed != null && (f.op == Op.IN || f.op == Op.EQ)) {
        Text(label, Modifier.padding(top = 8.dp).semantics { heading() }, style = MaterialTheme.typography.titleSmall)
        Column(Modifier.testTag("filter:" + f.name)) {
            if (f.op == Op.EQ) Pick(look.texts.any, value.isEmpty()) { onChange(emptyList()) }
            for (v in allowed) {
                if (f.op == Op.EQ) Pick(look.words(column, v), v in value) { onChange(listOf(v)) }
                else Tick(look.words(column, v), v in value) { on -> onChange(if (on) allowed.filter { it == v || it in value } else value - v) }
            }
        }
        return
    }
    val text = value.joinToString(",")
    OutlinedTextField(
        text, { onChange(listOf(it)) }, Modifier.fillMaxWidth().testTag("filter:" + f.name), label = { Text(label) }, isError = wrong,
        supportingText = if (wrong) ({ Text(look.texts.wrongFilter) }) else null, singleLine = true,
        placeholder = if (column.kind == Kind.DATE) ({ Text("2026-12-31") }) else null,
        trailingIcon = if (column.kind == Kind.DATE) ({ DateButton(look.texts, label, text) { onChange(listOf(it)) } }) else null,
        // Number pads often have no minus sign and no comma, so only a single whole number gets one.
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = if (column.kind == Kind.INT && f.op != Op.IN) KeyboardType.Number else KeyboardType.Text),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DateButton(texts: Texts, label: String, value: String, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    IconPress(Icons.calendar, texts.pickDate(label)) { open = true }
    if (!open) return
    val day = runCatching { LocalDate.parse(value.trim()) }.getOrNull()
    val picker = rememberDatePickerState(day?.atStartOfDay(ZoneOffset.UTC)?.toInstant()?.toEpochMilli())
    DatePickerDialog({ open = false }, {
        TextButton({
            picker.selectedDateMillis?.let { onPick(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) }
            open = false
        }) { Text(texts.done) }
    }, dismissButton = { TextButton({ open = false }) { Text(texts.close) } }) { DatePicker(picker) }
}

/** Which columns show, and in what order. The last one shown cannot be hidden. */
@Composable
internal fun <Row> ColumnSheet(look: Look<Row>, onClose: () -> Unit) {
    val table = look.table
    look.state.view // drawn again after every change
    Sheet(look.texts.columns, onClose, { close -> TextButton(close) { Text(look.texts.done) } }) {
        val order = table.columnOrder
        val shown = order.count { !table.isColumnHidden(it) }
        order.forEachIndexed { i, id ->
            val title = look.spec.column(id).title
            val on = !table.isColumnHidden(id)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Tick(title, on, Modifier.weight(1f).testTag("column:$id"), enabled = !on || shown > 1) { table.setColumnHidden(id, !it) }
                IconPress(Icons.up, look.texts.moveUp(title), i > 0) { table.moveColumn(id, i - 1) }
                IconPress(Icons.down, look.texts.moveDown(title), i < order.size - 1) { table.moveColumn(id, i + 1) }
            }
        }
    }
}
