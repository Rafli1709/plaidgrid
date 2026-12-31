// SPDX-License-Identifier: MIT
// Editing: one cell of the table turned into a field, or every field of a card in a sheet. The core checks and saves a change; what is
// typed is read the way the table's locale writes it.

package io.github.rafli1709.plaidgrid.compose

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import io.github.rafli1709.plaidgrid.Change
import io.github.rafli1709.plaidgrid.Column as TableColumn
import io.github.rafli1709.plaidgrid.EditCode
import io.github.rafli1709.plaidgrid.EditProblem
import io.github.rafli1709.plaidgrid.EditResult
import io.github.rafli1709.plaidgrid.Json
import io.github.rafli1709.plaidgrid.Kind
import io.github.rafli1709.plaidgrid.RowView
import io.github.rafli1709.plaidgrid.Status
import io.github.rafli1709.plaidgrid.TableSpec
import kotlinx.coroutines.CancellationException

/** One value being changed. [initial] is what the field held when it opened: a field left alone is not saved. */
@Stable
internal class Field(val column: TableColumn, val initial: String, typed: String = initial) {
    var text by mutableStateOf(typed)
    var problem by mutableStateOf("")
    val focus = FocusRequester()
}

/** The fields that are open: one of a cell, or a card's in a [sheet]. */
@Stable
internal class Editor(val id: String, val name: String, val sheet: Boolean, val fields: List<Field>) {
    /** What is wrong with the whole change. */
    var problem by mutableStateOf("")
    var busy by mutableStateOf(false)

    /** Until its first field has had the focus; a row that scrolls back into view does not take it again. */
    var fresh = true

    /** Whether one of its fields or buttons has the focus: only then is there a focus to put somewhere when they go. */
    var focused = false

    companion object {
        /** Keeps what was typed when the phone is turned. */
        fun saver(spec: TableSpec): Saver<MutableState<Editor?>, String> = Saver(
            save = { state -> state.value?.let { e -> Json.write(listOf(e.id, e.name, e.sheet, e.fields.map { listOf(it.column.id, it.initial, it.text) })) } },
            restore = { saved ->
                val (id, name, sheet, fields) = Json.parse(saved) as List<*>
                // A new version of the app may have another definition: a column that is gone takes the fields with it.
                val open = (fields as List<*>).map { f -> (f as List<*>).let { (column, initial, typed) -> spec.columns.find { it.id == column }?.let { Field(it, initial as String, typed as String) } } }
                if (null in open) null else mutableStateOf(Editor(id as String, name as String, sheet as Boolean, open.filterNotNull()))
            },
        )
    }
}

/** Opens, saves and closes the fields of one table. */
@Stable
internal class Edits<Row>(private val state: PlaidTableState<Row>, editor: MutableState<Editor?>) {
    var editor by editor
        private set

    /** What a screen reader says after a save. */
    var said by mutableStateOf("")
        private set

    /** A refusal that came when its fields were closed already: it has no other place to stand. */
    var refused by mutableStateOf("")
    val marks = numberMarks(state.table.locale)

    fun open(look: Look<Row>, row: RowView<Row>, columns: List<TableColumn>, sheet: Boolean) {
        if (editor?.busy == true) return
        refused = ""
        editor = Editor(row.id, look.name(row), sheet, columns.map { c -> Field(c, inputText(c, row.cells.first { it.id == c.id }.value, marks)) })
    }

    fun close() {
        editor = null
    }

    /** Whether the row or the column of a cell's field has left the screen. A load that is still running says nothing yet. */
    fun gone(e: Editor): Boolean =
        state.view.let { view -> view.status != Status.LOADING && (view.rows.none { it.id == e.id } || view.headers.none { it.id == e.fields.single().column.id }) }

    private fun say(text: String) {
        said = if (said == text) text + "\u00a0" else text // the same words twice are told apart, so that they are read again
    }

    private fun words(texts: Texts, problem: EditProblem, column: TableColumn?): String =
        if (problem.code == EditCode.SAVE_FAILED && problem.reason != "") problem.reason // the save function's own words
        else texts.editError(problem.code, column?.kind ?: Kind.TEXT, if (column == null) "" else example(column, marks))

    /** Saves the fields that were changed and closes them, or says at each field what is wrong. */
    suspend fun save(texts: Texts, close: () -> Unit, onEdit: ((Change<Row>) -> Unit)?) {
        val e = editor ?: return
        if (e.busy) return
        e.problem = ""
        val changes = LinkedHashMap<String, String>()
        for (f in e.fields) {
            f.problem = ""
            if (f.text == f.initial) continue
            val typed = typedText(f.column, f.text, marks)
            if (typed == null) f.problem = words(texts, EditProblem(f.column.id, EditCode.BAD_VALUE), f.column) else changes[f.column.id] = typed
        }
        if (e.fields.any { it.problem != "" }) return show(e)
        if (changes.isEmpty()) return close()
        val before = state.view.rows.find { it.id == e.id }?.row
        e.busy = true
        val result = try {
            state.table.edit(e.id, changes)
        } catch (x: CancellationException) {
            throw x
        } catch (x: RuntimeException) {
            EditResult(false, problems = listOf(EditProblem("", EditCode.SAVE_FAILED, x.message ?: x.toString())))
        } finally {
            e.busy = false
        }
        if (result.ok) {
            if (editor === e) close()
            say(texts.saved)
            val row = state.view.rows.find { it.id == e.id }?.row ?: before
            if (row != null && result.changes.isNotEmpty()) onEdit?.invoke(Change(e.id, result.changes, row))
            return
        }
        if (editor !== e) {
            refused = words(texts, result.problems.first(), null)
            return
        }
        for (p in result.problems) {
            val f = e.fields.find { it.column.id == p.column }
            if (f != null) f.problem = words(texts, p, f.column) else e.problem = words(texts, p, null)
        }
        show(e)
    }

    /** Goes to the first field with a problem. A field whose row was scrolled away meanwhile is not on the screen to go to. */
    private fun show(e: Editor) {
        runCatching { e.fields.find { it.problem != "" }?.focus?.requestFocus() }
    }
}

/** A field for a column: a list for allowed values and yes or no, a date with a calendar, or a text. */
@Composable
internal fun <Row> EditField(look: Look<Row>, e: Editor, f: Field, problem: String, onDone: () -> Unit) {
    val column = f.column
    val choices = if (column.kind == Kind.BOOL) listOf("true", "false") else column.allowed
    if (choices != null) return Choice(look, e, f, choices, problem)
    var typed by remember(f) { mutableStateOf(TextFieldValue(f.text, if (e.sheet) TextRange(f.text.length) else TextRange(0, f.text.length))) }
    if (typed.text != f.text) typed = TextFieldValue(f.text, TextRange(f.text.length)) // picked from the calendar
    OutlinedTextField(
        typed,
        {
            typed = it
            f.text = it.text
        },
        Modifier.fillMaxWidth().focusRequester(f.focus).testTag("edit:" + column.id), readOnly = e.busy, label = { Text(column.title) }, isError = problem != "", supportingText = wrong(problem),
        placeholder = if (column.kind == Kind.DATE) ({ Text("2026-12-31") }) else null,
        trailingIcon = if (column.kind == Kind.DATE) ({ DateButton(look.texts, column.title, f.text) { if (!e.busy) f.text = it } }) else null,
        singleLine = f.initial.none { it == '\n' || it == '\r' }, // one line would drop the line breaks
        // As in the filter form: number pads often have no minus sign and no comma.
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = column.kind == Kind.TEXT, keyboardType = if (column.kind == Kind.INT) KeyboardType.Number else KeyboardType.Text, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions { onDone() },
    )
}

private fun wrong(problem: String): (@Composable () -> Unit)? = if (problem == "") null else ({ Text(problem, Modifier.semantics { liveRegion = LiveRegionMode.Assertive }) })

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun <Row> Choice(look: Look<Row>, e: Editor, f: Field, allowed: List<String>, problem: String) {
    var open by remember { mutableStateOf(false) }
    val column = f.column
    fun words(value: String) = if (value == "") look.texts.noValue else look.words(column, value)
    ExposedDropdownMenuBox(open, { open = it && !e.busy }) {
        OutlinedTextField(
            if (f.text == "") "" else words(f.text), {}, Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable).focusRequester(f.focus).testTag("edit:" + column.id),
            readOnly = true, label = { Text(column.title) }, isError = problem != "", supportingText = wrong(problem), trailingIcon = { Icon(if (open) Icons.collapse else Icons.expand, null) }, singleLine = true,
        )
        ExposedDropdownMenu(open, { open = false }, Modifier.testTag("choices")) {
            // An empty choice only where the value may be empty; a value outside the list stays until it is changed.
            val values = (if (!column.required || f.initial == "") listOf("") else emptyList()) + allowed + if (f.initial == "" || f.initial in allowed) emptyList() else listOf(f.initial)
            for (v in values) DropdownMenuItem({ Text(words(v)) }, {
                f.text = v
                open = false
            }, trailingIcon = if (v == f.text) ({ Icon(Icons.check, null) }) else null)
        }
    }
}

/** The field in place of a cell, with its buttons under it. */
@Composable
internal fun <Row> CellEditor(look: Look<Row>, e: Editor, modifier: Modifier) {
    val f = e.fields.single()
    BackHandler(!e.busy) { look.cancel() }
    LaunchedEffect(e) {
        if (e.fresh) f.focus.requestFocus()
        e.fresh = false
    }
    Column(
        // A field that goes with its row loses the focus too, but that is no choice of anybody's.
        modifier.onFocusChanged { if (it.hasFocus || !look.edits.gone(e)) e.focused = it.hasFocus }.onPreviewKeyEvent {
            val leave = it.key == Key.Escape && it.type == KeyEventType.KeyDown && !e.busy
            if (leave) look.cancel()
            leave
        },
    ) {
        EditField(look, e, f, f.problem.ifEmpty { e.problem }) { look.save() }
        Row(Modifier.align(Alignment.End)) {
            IconPress(Icons.check, look.texts.save, !e.busy) { look.save() }
            IconPress(Icons.close, look.texts.cancel, !e.busy) { look.cancel() }
        }
    }
}

/** Every field of a card that can be changed. */
@Composable
internal fun <Row> EditSheet(look: Look<Row>, e: Editor) {
    Sheet(look.texts.editRow(e.name), { look.cancel() }, { close ->
        TextButton(close) { Text(look.texts.cancel) }
        Button({ look.save(close) }, enabled = !e.busy) { Text(look.texts.save) }
    }) { close ->
        if (e.problem != "") Text(e.problem, Modifier.padding(bottom = 8.dp).semantics { liveRegion = LiveRegionMode.Assertive }, color = MaterialTheme.colorScheme.error)
        for (f in e.fields) EditField(look, e, f, f.problem) { look.save(close) }
    }
}

/** Under the bar when a change was refused after its fields were closed. */
@Composable
internal fun Refused(text: String, texts: Texts, onClose: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(start = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Assertive }, color = MaterialTheme.colorScheme.error)
        IconPress(Icons.close, texts.close, onClick = onClose)
    }
}

/** Closes the field of a cell when its row or its column goes, and what was typed with it. */
@Composable
internal fun <Row> CloseWhenGone(look: Look<Row>, e: Editor) {
    val gone = look.edits.gone(e)
    LaunchedEffect(e, gone) { if (gone) look.cancel() }
}
