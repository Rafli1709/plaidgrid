// SPDX-License-Identifier: MIT
// Under the table: which rows show, the pages and how many rows a page has.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun <Row> Pager(look: Look<Row>, sizes: List<Int>) {
    val view = look.state.view
    val texts = look.texts
    FlowRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), Arrangement.spacedBy(16.dp), Arrangement.Center, itemVerticalAlignment = Alignment.CenterVertically) {
        Text(
            if (view.rows.isEmpty()) "" else texts.shown(look.number(view.from), look.number(view.to), look.number(view.total)),
            Modifier.semantics { liveRegion = LiveRegionMode.Polite }.testTag("status"), color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        PageSize(look, sizes)
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconPress(Icons.left, texts.previous, view.page > 1) { look.table.goToPage(view.page - 1) }
            for (n in view.window) {
                if (n == null) Text("…", Modifier.padding(horizontal = 8.dp))
                else {
                    val name = Modifier.widthIn(min = 48.dp).semantics {
                        contentDescription = texts.page(look.number(n))
                        selected = n == view.page
                    }
                    if (n == view.page) FilledTonalButton({}, name) { Text(look.number(n)) } else TextButton({ look.table.goToPage(n) }, name) { Text(look.number(n)) }
                }
            }
            IconPress(Icons.right, texts.next, view.page < view.pages) { look.table.goToPage(view.page + 1) }
        }
    }
}

/** The sizes to offer: the definition's own among them, and none that the server would refuse. */
@Composable
private fun <Row> PageSize(look: Look<Row>, sizes: List<Int>) {
    var open by remember { mutableStateOf(false) }
    val view = look.state.view
    val spec = look.spec
    val offered = remember(spec, sizes, view.perPage) { (sizes + spec.pageSize + view.perPage).filter { it <= spec.maxPageSize }.distinct().sorted() }
    if (offered.size < 2) return
    Box {
        TextButton({ open = true }, Modifier.testTag("size")) {
            Text(look.texts.perPage + ": " + look.number(view.perPage))
            Icon(Icons.expand, null)
        }
        DropdownMenu(open, { open = false }) {
            for (n in offered) {
                DropdownMenuItem({ Text(look.number(n)) }, {
                    open = false
                    look.table.setPageSize(n)
                }, trailingIcon = if (n == view.perPage) ({ Icon(Icons.check, null) }) else null)
            }
        }
    }
}
