// SPDX-License-Identifier: MIT
// Invoices as cards on a phone and as a table on a tablet, from rows in memory, which can be edited, or from a stand-in server. The
// number stays in place while the table scrolls sideways, and the invoices can be saved as an Excel file.

package io.github.rafli1709.plaidgrid.example

import android.content.ActivityNotFoundException
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import io.github.rafli1709.plaidgrid.Change
import io.github.rafli1709.plaidgrid.ExportRows
import io.github.rafli1709.plaidgrid.LocalRows
import io.github.rafli1709.plaidgrid.ServerAnswer
import io.github.rafli1709.plaidgrid.Table
import io.github.rafli1709.plaidgrid.XLSX_TYPE
import io.github.rafli1709.plaidgrid.compose.PlaidTable
import io.github.rafli1709.plaidgrid.compose.rememberPlaidTable
import io.github.rafli1709.plaidgrid.defineTable
import io.github.rafli1709.plaidgrid.readQuery
import java.time.LocalDate
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme(if (isSystemInDarkTheme()) darkColorScheme() else lightColorScheme()) {
                Surface(Modifier.fillMaxSize()) { Example() }
            }
        }
    }
}

private data class Invoice(val no: String, val client: String, val status: String, val amount: String, val due: LocalDate)

private fun value(row: Invoice, column: String): Any? = when (column) {
    "no" -> row.no
    "client" -> row.client
    "status" -> row.status
    "amount" -> row.amount
    else -> row.due
}

/** An invoice with the values that were changed in the table, each in the type it has here. */
private fun changed(row: Invoice, new: Map<String, Any?>): Invoice = row.copy(
    client = new.getOrElse("client") { row.client } as String, status = new.getOrElse("status") { row.status } as String,
    amount = new.getOrElse("amount") { row.amount } as String, due = new.getOrElse("due") { row.due } as LocalDate,
)

private val SPEC = defineTable(
    """
    { "v": 1, "rowId": "no", "columns": [
      { "id": "no", "title": "Nomor", "kind": "text", "sortable": true, "searchable": true, "pin": "start" },
      { "id": "client", "title": "Klien", "kind": "text", "sortable": true, "searchable": true, "priority": 1, "editable": true, "required": true },
      { "id": "status", "title": "Status", "kind": "text", "allowed": ["draft", "sent", "paid", "late"], "sortable": true, "editable": true, "required": true },
      { "id": "amount", "title": "Jumlah", "kind": "decimal", "sortable": true, "format": "idr", "editable": true, "required": true },
      { "id": "due", "title": "Jatuh tempo", "kind": "date", "sortable": true, "editable": true, "required": true } ],
      "filters": [
        { "name": "status", "column": "status", "op": "in" },
        { "name": "min", "column": "amount", "op": "gte" },
        { "name": "from", "column": "due", "op": "gte" },
        { "name": "to", "column": "due", "op": "lte" } ],
      "sort": { "default": "-due" } }
    """,
)

private val LABELS = mapOf("status" to mapOf("draft" to "Draf", "sent" to "Terkirim", "paid" to "Lunas", "late" to "Terlambat"))
private val CLIENTS = listOf("Toko Mandiri", "CV Sinar Laut", "Warung Bu Tini", "PT Karya Timur", "Kopi Losari", "Bengkel Jaya", "Apotek Sehat")

/** Invented invoices, the same every time. */
private val INVOICES = List(133) { i ->
    val n = i * 7919 % 1000
    Invoice("INV-%04d".format(Locale.ROOT, i + 1), CLIENTS[n % CLIENTS.size], listOf("draft", "sent", "paid", "late")[n % 4], "${(n + 3) * 12500}.00", LocalDate.of(2026, 1, 5).plusDays(n % 360L))
}

/** The rows in memory, for as long as the app runs. An app of your own has its database here. */
private var invoices by mutableStateOf(INVOICES)

/** Answers like a server with one of plaidgrid's adapters: only the page that was asked for. */
private suspend fun server(query: String): ServerAnswer<Invoice> {
    delay(700)
    val view = Table(SPEC, LocalRows(INVOICES), query = query, read = ::value).view()
    return ServerAnswer(view.rows.map { it.row }, view.total, view.page, view.perPage, readQuery(SPEC, query).problems)
}

@Composable
private fun Example() {
    val indonesian = Locale.forLanguageTag("id-ID")
    var remote by rememberSaveable { mutableStateOf(false) }
    var said by rememberSaveable { mutableStateOf<String?>(null) }
    val state = key(remote) {
        if (remote) rememberPlaidTable(SPEC, indonesian, read = ::value, load = ::server) else {
            val save: suspend (Change<Invoice>) -> Unit = { change -> invoices = invoices.map { if (it.no == change.id) changed(it, change.changes) else it } }
            rememberPlaidTable(SPEC, invoices, indonesian, save = save, write = ::changed, read = ::value)
        }
    }
    val scope = rememberCoroutineScope()
    val files = LocalContext.current.contentResolver
    // Android's own window asks where the file should go, so the app needs no permission.
    val saveFile = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(XLSX_TYPE)) { place ->
        if (place != null) scope.launch {
            said = try {
                val file = state.table.exportXlsx(ExportRows.MATCHING, sheet = "Tagihan")
                // To the end, also when the phone is turned meanwhile. "wt" empties a file that is saved over: "w" would leave the rest of a longer one.
                withContext(Dispatchers.IO + NonCancellable) { files.openOutputStream(place, "wt")!!.use { it.write(file) } }
                "File Excel sudah disimpan."
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                "File Excel tidak dapat disimpan: ${e.message}"
            }
        }
    }
    Column(Modifier.safeDrawingPadding()) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Tagihan", Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall)
            TextButton({
                try {
                    saveFile.launch("Tagihan.xlsx")
                } catch (_: ActivityNotFoundException) {
                    said = "Ponsel ini tidak dapat menyimpan file."
                }
            }) { Text("Simpan Excel") }
            TextButton({ remote = !remote }) { Text(if (remote) "Dari server" else "Dari memori") }
        }
        key(remote) {
            PlaidTable(
                state, Modifier.weight(1f), indonesian, labels = LABELS,
                cells = mapOf("status" to { cell, _ -> Badge(cell.text) }),
                actions = { TextButton({ said = state.table.selection().let { if (it.allMatching) "Semua yang cocok dengan “${it.query}”, kecuali ${it.except.size}" else it.ids.joinToString(", ") } }) { Text("Arsipkan") } },
                onRowClick = { said = "${it.id}, ${it.row.client}" },
            )
        }
    }
    said?.let { AlertDialog({ said = null }, { TextButton({ said = null }) { Text("OK") } }, text = { Text(it) }) }
}

@Composable
private fun Badge(status: String) {
    val colors = MaterialTheme.colorScheme
    val (paper, ink) = when (status) {
        "late" -> colors.errorContainer to colors.onErrorContainer
        "paid" -> colors.primaryContainer to colors.onPrimaryContainer
        else -> colors.surfaceContainerHighest to colors.onSurfaceVariant
    }
    Text(LABELS.getValue("status").getValue(status), Modifier.background(paper, MaterialTheme.shapes.small).padding(horizontal = 10.dp, vertical = 2.dp), color = ink, style = MaterialTheme.typography.labelLarge)
}
