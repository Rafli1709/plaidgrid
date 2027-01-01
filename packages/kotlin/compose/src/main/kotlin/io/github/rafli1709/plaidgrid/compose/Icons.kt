// SPDX-License-Identifier: MIT
// The few icons the table needs, drawn here so that the library needs no icon package.

package io.github.rafli1709.plaidgrid.compose

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

private fun icon(name: String, path: String): Lazy<ImageVector> = lazy(LazyThreadSafetyMode.NONE) {
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).addPath(
        addPathNodes(path), stroke = SolidColor(Color.Black), strokeLineWidth = 2f, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
    ).build()
}

internal object Icons {
    val calendar by icon("calendar", "M8 3V7M16 3V7M4 10H20M6 5H18Q20 5 20 7V18Q20 20 18 20H6Q4 20 4 18V7Q4 5 6 5Z")
    val edit by icon("edit", "M15.75 3.75L20.25 8.25L9 19.5L3.75 20.25L4.5 15ZM13.5 6L18 10.5")
    val expand by icon("expand", "M7 10L12 15L17 10")
    val check by icon("check", "M5 12.5L10 17.5L19 7.5")
    val close by icon("close", "M6 6L18 18M18 6L6 18")
    val collapse by icon("collapse", "M7 14L12 9L17 14")
    val left by icon("left", "M14.5 6L8.5 12L14.5 18")
    val right by icon("right", "M9.5 6L15.5 12L9.5 18")
    val up by icon("up", "M12 19V5M6 11L12 5L18 11")
    val search by icon("search", "M20 20L15.5 15.5M17 11A6 6 0 1 1 5 11A6 6 0 1 1 17 11Z")
    val filter by icon("filter", "M4 6H20M7 12H17M10 18H14")
    val sort by icon("sort", "M8 5V19M4 15L8 19L12 15M16 19V5M12 9L16 5L20 9")
    val grip by icon("grip", "M9 6H9.01M15 6H15.01M9 12H9.01M15 12H15.01M9 18H9.01M15 18H15.01")
    val pin by icon("pin", "M9 3H15L14.25 9.75L18 13.5V15H6V13.5L9.75 9.75ZM12 15V21.75")
    val columns by icon("columns", "M5 5H19V19H5ZM12 5V19")
    val down by icon("down", "M12 5V19M6 13L12 19L18 13")
}
