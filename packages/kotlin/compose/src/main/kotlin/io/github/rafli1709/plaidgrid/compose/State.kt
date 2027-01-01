// SPDX-License-Identifier: MIT
// The table's state on a screen: the core's table with a view that Compose can watch.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import io.github.rafli1709.plaidgrid.Change
import io.github.rafli1709.plaidgrid.LocalRows
import io.github.rafli1709.plaidgrid.PagingMode
import io.github.rafli1709.plaidgrid.RemoteRows
import io.github.rafli1709.plaidgrid.ServerAnswer
import io.github.rafli1709.plaidgrid.Source
import io.github.rafli1709.plaidgrid.Table
import io.github.rafli1709.plaidgrid.TableSpec
import io.github.rafli1709.plaidgrid.TableView
import java.util.Locale

/**
 * A table on a screen. [rememberPlaidTable] makes one that lives as long as the screen; make one yourself around a [Table] to keep it
 * in a view model, and call [destroy] when that ends.
 */
@Stable
public class PlaidTableState<Row>(
    /** The core's table, for everything this class does not repeat: search, sort, filters, pages, selection, columns, CSV and Excel. */
    public val table: Table<Row>,
) {
    /** Everything the screen shows now; reading it in a composable follows every change. */
    public var view: TableView<Row> by mutableStateOf(table.view())
        private set
    private val stop = table.subscribe { view = it }

    /** Ends the table: a running load stops and [view] no longer changes. */
    public fun destroy() {
        stop()
        table.destroy()
    }
}

@Composable
private fun <Row> remembered(
    spec: TableSpec, locale: Locale, query: String, save: (suspend (Change<Row>) -> Any?)?, write: ((Row, Map<String, Any?>) -> Row)?, read: (Row, String) -> Any?, source: () -> Source<Row>,
): PlaidTableState<Row> {
    val latest by rememberUpdatedState(read)
    val latestSave by rememberUpdatedState(save)
    val latestWrite by rememberUpdatedState(write)
    fun make(): PlaidTableState<Row> = PlaidTableState(
        Table(
            spec, source(), locale, query, PagingMode.PAGES, textOrder = textOrder(locale), save = if (save == null) null else ({ latestSave?.invoke(it) }),
            write = if (write == null) null else ({ row, changes -> (latestWrite ?: write)(row, changes) }), read = { row, column -> latest(row, column) },
        ),
    )
    val state = rememberSaveable(
        spec, locale,
        saver = Saver(save = { it.table.save() }, restore = { saved: String -> make().also { it.table.restore(saved) } }),
        init = ::make,
    )
    DisposableEffect(state) { onDispose { state.destroy() } }
    return state
}

private val fromMap: (Any?, String) -> Any? = { row, column -> (row as? Map<*, *>)?.get(column) }

/**
 * A table over rows in memory: it searches, filters, sorts and pages them itself. Give it other [rows] and it shows those, with the
 * search and the rest as they were. [read] gives a row's value for a column id; rows that are maps need none. What people chose
 * survives turning the phone and Android stopping the app.
 *
 * [save] and [write] are for editing, as in the core's [Table]. Store the change in your own rows in [save]: without it only the table
 * has the new value, and it is gone when the phone is turned.
 */
@Composable
public fun <Row> rememberPlaidTable(
    spec: TableSpec,
    rows: List<Row>,
    locale: Locale = Locale.getDefault(),
    /** A starting state, as the core's toQuery() wrote it. */
    query: String = "",
    save: (suspend (change: Change<Row>) -> Any?)? = null,
    write: ((row: Row, changes: Map<String, Any?>) -> Row)? = null,
    read: (row: Row, column: String) -> Any? = fromMap,
): PlaidTableState<Row> {
    val state = remembered(spec, locale, query, save, write, read) { LocalRows(rows) }
    // The rows it was made with are there already; only a later list is news.
    var shown by androidx.compose.runtime.remember(state) { mutableStateOf(rows) }
    LaunchedEffect(state, rows) {
        if (rows !== shown) {
            shown = rows
            state.table.setRows(rows)
        }
    }
    return state
}

/**
 * A table over a server's rows. [load] gets the query to send and gives the answer (answerFromJson reads one); it is cancelled when a
 * newer request replaces it. Do the network work in withContext(Dispatchers.IO), or with a client that is suspending by itself. Its rows
 * can be edited when there is a [save], which sends a change to the server; [write] is needed too for rows that are not maps.
 */
@Composable
public fun <Row> rememberPlaidTable(
    spec: TableSpec,
    locale: Locale = Locale.getDefault(),
    query: String = "",
    read: (row: Row, column: String) -> Any? = fromMap,
    save: (suspend (change: Change<Row>) -> Any?)? = null,
    write: ((row: Row, changes: Map<String, Any?>) -> Row)? = null,
    load: suspend (query: String) -> ServerAnswer<Row>,
): PlaidTableState<Row> {
    val scope = rememberCoroutineScope()
    val latest by rememberUpdatedState(load)
    return remembered(spec, locale, query, save, write, read) { RemoteRows(scope) { latest(it) } }
}
