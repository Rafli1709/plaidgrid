# plaidgrid for Kotlin and Android

The same table definition that the browser, Node and PHP read, in Kotlin. Two packages:

- **`plaidgrid-core`**: search, sorting, filters, paging, selection, editing, the query format, CSV and Excel, with no Android in it. Plain Kotlin on Java 11, so it runs on Android 8 (API 26) and later, and on a server or a desktop.
- **`plaidgrid-compose`**: the table for Jetpack Compose with Material 3. Rows are cards on a phone and a table where there is room.

The core gives the same answers as the others on all 231 shared cases, the 35 for editing among them. Its Excel files hold the same cells as those of the web core.

## Put it in an app

From Maven Central, in `app/build.gradle.kts`, with `google()` and `mavenCentral()` among the app's repositories:

```kotlin
dependencies {
    implementation("io.github.rafli1709.plaidgrid:plaidgrid-compose:0.1.0")   // brings plaidgrid-core
}
```

For the core alone, `io.github.rafli1709.plaidgrid:plaidgrid-core:0.1.0`. Both need Kotlin 2.4 or later, `minSdk` 26 and, for the Compose table, `compileSdk` 37.1.

To use a version that is not released, an app takes the packages from files, in one of two ways.

**From a copy of this repository** beside the app, or as a Git submodule in it. Gradle builds plaidgrid with the app. In the app's `settings.gradle.kts`:

```kotlin
includeBuild("../plaidgrid/packages/kotlin")
```

The line in `app/build.gradle.kts` stays the same.

[`examples/android`](../../examples/android) does it this way. The app and plaidgrid must use the same version of the Android Gradle plugin; plaidgrid has 9.5.3.

**From a folder in the app's own repository.** Here, once, and again after a change:

```sh
cd packages/kotlin
./gradlew publishAllPublicationsToFolderRepository    # writes build/maven
cp -r build/maven ../../../my-app/vendor
```

and in the app's `settings.gradle.kts`, `maven { url = uri("vendor") }` where its other repositories are. The line in `app/build.gradle.kts` stays the same here too.

## A table

```kotlin
val invoices = defineTable(json)   // once, not in a composable

@Composable
fun InvoicesScreen(rows: List<Invoice>, open: (String) -> Unit) {
    val table = rememberPlaidTable(invoices, rows) { row, column ->
        when (column) {
            "no" -> row.no
            "client" -> row.client
            "status" -> row.status
            else -> row.amount
        }
    }
    PlaidTable(table, Modifier.fillMaxSize(), onRowClick = { open(it.id) })
}
```

Rows that are maps need no reader. Another list of rows shows at once, with the search, the filters and the page as they were. What people chose survives turning the phone and Android stopping the app.

**With rows on a server,** give a loader instead. It gets the query, asks a Node or PHP adapter, and `answerFromJson` reads the answer. A newer request cancels it, so fast typing never shows old rows:

```kotlin
val table = rememberPlaidTable(invoices) { query ->
    answerFromJson(api.get("/api/invoices?$query"))
}
```

A failed load keeps the old rows and shows Try again. To keep a table in a view model, make a `PlaidTableState(Table(invoices, RemoteRows(viewModelScope) { ... }))` there and call its `destroy()` in `onCleared()`.

| Setting of `PlaidTable` | Default | |
|---|---|---|
| `locale`, `texts` | the phone's | Numbers and words. `Texts` is English and `IndonesianTexts` Indonesian; extend one to change or translate. How cells read follows the locale of `rememberPlaidTable` |
| `labels` | none | Words for raw values, by column: `mapOf("status" to mapOf("late" to "Overdue"))` |
| `cells` | none | Your own drawing of a column's cells, such as a badge |
| `selectable` | `true` | A check box per row, and "Select all 133 matching rows" |
| `actions` | none | Buttons for the picked rows; read `table.table.selection()` in them |
| `onRowClick` | none | A tap on a row or a card |
| `editing` | `true` | A pencil on what can be [edited](#editing) |
| `canEdit` | all | `(row, column) -> Boolean`: which cells the screen offers to edit |
| `onEdit` | none | Called after a change is stored |
| `layout`, `cardBelow` | `AUTO`, 600 dp | Cards below this width, or always one of the two |
| `pageSizes` | 10, 20, 50, 100 | Sizes to offer, none above the definition's `maxSize` |

`table.table` is the core's `Table`: `setSearch`, `sortBy`, `setFilter`, `setFilters`, `goToPage`, `select`, `setColumnHidden`, `setColumnPinned`, `edit`, `exportCsv`, `exportXlsx`, `toQuery`, `fromQuery`, `save` and `restore`, and `table.view` is what the screen shows now. The saved state is the same JSON as the web table's `getState()`.

## Editing

Columns that the definition marks [`editable`](../../docs/definition.md#editing) get a pencil in each of their cells, and a card gets one for all its fields. With rows in memory that is all it takes, but store the change in your own rows too: a table made on the screen is made again when the phone is turned, and then shows your rows.

```kotlin
val table = rememberPlaidTable(
    invoices, rows,
    save = { change -> rows = rows.map { if (it["no"] == change.id) it + change.changes else it } },
)
PlaidTable(table, canEdit = { row, column -> row["status"] != "paid" })
```

Rows from a server can be edited when there is a `save`, which sends the change to it:

```kotlin
val table = rememberPlaidTable(
    invoices,
    save = { change -> api.patch("/api/invoices", Json.write(mapOf("id" to change.id, "changes" to change.changes))) },
) { query -> answerFromJson(api.get("/api/invoices?$query")) }
```

- **`save` gets the changed values only,** in the types the rows hold, and only when all of them are right. Throw to refuse: the field stays open with your message. A map it gives back, such as a time the server set, goes into the row too.
- **Numbers are typed the way the locale writes them,** a percent as a percent. Allowed values and yes or no are a list, and a date has a calendar.
- The row keeps its place until the next search, filter or sort, and changes to one row are saved one after another.

Rows that are not maps need `write`, which gives a copy of the row with the new values:

```kotlin
val table = rememberPlaidTable(
    invoices, rows,
    save = { change -> repository.update(change.id, change.changes) },
    write = { row, new -> row.copy(client = new.getOrElse("client") { row.client } as String, amount = new.getOrElse("amount") { row.amount } as BigDecimal?) },
    read = ::value,
)
```

**From code,** `table.table.edit("INV-001", mapOf("amount" to "1500000", "due" to "2026-12-31"))` does the same, with numbers written as `12.5` and dates as `2026-12-31` in every locale. It is a suspending function, and it never throws on a wrong value: the answer has `ok`, and `problems` with a column, a code and a reason. `Table` takes the same `save` and `write`.

A server in Kotlin reads what `save` sent with `readEdit(invoices, json)`. **It must check who may change which row and column:** `canEdit` only chooses what the screen offers.

## Pinned columns

A column that the definition gives `"pin": "start"` or `"end"` stays in place while the table scrolls sideways. People pin and unpin columns themselves in the Columns sheet, and `table.table.setColumnPinned("client", Pin.START)` does it from code; null lets a column scroll again. Pins are part of the saved state.

- **Pinned columns come first and last,** whatever their place in the definition, in the exports too. The check boxes stay with the columns at the start.
- **When they would take more than three quarters of the width,** they scroll with the rest.
- **On cards** nothing scrolls sideways, so a pin only changes the order of the fields.

## Excel

`table.table.exportXlsx(ExportRows.MATCHING)` gives the columns shown as an `.xlsx` file, a `ByteArray`, with real numbers, dates and yes/no values. A text is never a formula. `ExportRows.PAGE`, the default, is the page on the screen, and `MATCHING` every row that matches the search and filters; rows from a server are asked for page by page. `formatted = true` writes each cell as text, as shown, and `sheet` names the sheet.

It is a suspending function that makes the file on another thread, so a big table does not hold up the screen. Android's own window asks where the file should go, with no permission for the app to ask for:

```kotlin
val scope = rememberCoroutineScope()
val files = LocalContext.current.contentResolver
val saveFile = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(XLSX_TYPE)) { place ->
    if (place != null) scope.launch {
        val file = table.table.exportXlsx(ExportRows.MATCHING)
        withContext(Dispatchers.IO) { files.openOutputStream(place, "wt")!!.use { it.write(file) } }
    }
}
TextButton({ saveFile.launch("invoices.xlsx") }) { Text("Save as Excel") }
```

[`examples/android`](../../examples/android) does this too, and says so when it fails.

## What people get

- **On a phone:** a card per row. Priority 1 is its heading, 2 stands under it and 3 waits behind More, as in the web table. "Show more" adds the next page.
- **With room:** a table with a header that stays, and a tap on it to sort. A long press adds a second and third sort column. Wider than the screen, it scrolls sideways, while pinned columns stay in place.
- **For both:** a pencil where a value can be edited, a search box, and sheets for the order, for the filters (a form made from the definition) and for showing and pinning columns and dragging them into another order.

## Tests

```sh
./gradlew :plaidgrid-core:test                             # the shared cases and unit tests on this computer
./gradlew :plaidgrid-compose:connectedDebugAndroidTest     # the same cases and the table, on a phone or an emulator
```

GitHub's checks run both, the second on Android 8 and Android 16, and use the example app there with the emulator's own keyboard (`scripts/android-example.py`).

## Good to know

- `Table` belongs to one thread, the main one on Android. The loader may go where it likes (`withContext(Dispatchers.IO)`).
- In `plaidgrid-compose` text sorts by the phone's own ICU rules, as in a browser. The core alone has a simpler order for Latin letters; give `Table` a `textOrder` of your own for another.
- Rows in memory that you change in place, in the same list, show after `table.refresh()`.
- Not here yet: column widths dragged by hand, and Compose for iOS and the desktop.

MIT, like the rest of plaidgrid.
