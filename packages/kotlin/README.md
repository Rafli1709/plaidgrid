# plaidgrid for Kotlin and Android

The same table definition that the browser, Node and PHP read, in Kotlin. Two packages:

- **`plaidgrid-core`**: search, sorting, filters, paging, selection, the query format and CSV, with no Android in it. Plain Kotlin on Java 11, so it runs on Android 8 (API 26) and later, and on a server or a desktop.
- **`plaidgrid-compose`**: the table for Jetpack Compose with Material 3. Rows are cards on a phone and a table where there is room.

The core gives the same answers as the others on the 191 shared cases for reading and showing a table. The editing cases are not run: these packages do not edit, pin columns or export Excel yet, though they read definitions that do.

## Put it in an app

Nothing is on Maven Central yet. Until it is, an app takes the packages from files, in one of two ways. Both need Kotlin 2.4 or later, `minSdk` 26 and, for the Compose table, `compileSdk` 37.1.

**From a copy of this repository** beside the app, or as a Git submodule in it. Gradle builds plaidgrid with the app. In the app's `settings.gradle.kts`:

```kotlin
includeBuild("../plaidgrid/packages/kotlin")
```

and in `app/build.gradle.kts`:

```kotlin
dependencies {
    implementation("io.github.rafli1709.plaidgrid:plaidgrid-compose:0.1.0")   // brings plaidgrid-core
}
```

[`examples/android`](../../examples/android) does it this way. The app and plaidgrid must use the same version of the Android Gradle plugin; plaidgrid has 9.5.3.

**From a folder in the app's own repository.** Here, once, and again after a change:

```sh
cd packages/kotlin
./gradlew publishAllPublicationsToFolderRepository    # writes build/maven
cp -r build/maven ../../../my-app/vendor
```

and in the app's `settings.gradle.kts`, `maven { url = uri("vendor") }` where its other repositories are. The line in `app/build.gradle.kts` is the same.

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
| `layout`, `cardBelow` | `AUTO`, 600 dp | Cards below this width, or always one of the two |
| `pageSizes` | 10, 20, 50, 100 | Sizes to offer, none above the definition's `maxSize` |

`table.table` is the core's `Table`: `setSearch`, `sortBy`, `setFilter`, `setFilters`, `goToPage`, `select`, `setColumnHidden`, `exportCsv`, `toQuery`, `fromQuery`, `save` and `restore`, and `table.view` is what the screen shows now. The saved state is the same JSON as the web table's `getState()`.

## What people get

- **On a phone:** a card per row. Priority 1 is its heading, 2 stands under it and 3 waits behind More, as in the web table. "Show more" adds the next page.
- **With room:** a table with a header that stays, and a tap on it to sort. A long press adds a second and third sort column. Wider than the screen, it scrolls sideways.
- **For both:** a search box, and sheets for the order, for the filters (a form made from the definition) and for showing and moving columns.

## Tests

```sh
./gradlew :plaidgrid-core:test                             # the shared cases and unit tests on this computer
./gradlew :plaidgrid-compose:connectedDebugAndroidTest     # the same cases and the table, on a phone or an emulator
```

GitHub's checks run both, the second on Android 8 and Android 16, and use the example app there with the emulator's own keyboard (`scripts/android-example.py`).

## Good to know

- `Table` belongs to one thread, the main one on Android. The loader may go where it likes (`withContext(Dispatchers.IO)`).
- In `plaidgrid-compose` text sorts by the phone's own ICU rules, as in a browser. The core alone has a simpler order for Latin letters; give `Table` a `textOrder` of your own for another.
- Not here yet: column widths dragged by hand, and Compose for iOS and the desktop.

MIT, like the rest of plaidgrid.
