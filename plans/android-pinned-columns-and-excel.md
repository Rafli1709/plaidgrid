# Plan: pinned columns and Excel in the Android packages

Status: planned on 2027-01-01, not started. To be built in a cloud session. Delete this file in the last commit of the work.

## What people get

- **Pinned columns.** A column with `"pin": "start"` or `"end"` stays in place while a wide table scrolls sideways. The Columns sheet gets a pin button per column. Cards do not scroll sideways, so there a pin only changes the order of the fields.
- **Excel.** `table.table.exportXlsx()` gives the visible columns as an `.xlsx` file with real numbers, dates and yes/no values, and no library. The example app gets a button that saves one.

Both already exist on the web. Follow the web's behaviour unless this plan says otherwise, so that one definition and one saved state mean the same everywhere.

Not in this plan: dragging columns or column widths, colours or formulas in Excel, Compose for iOS or the desktop.

## Where to look

| What | Web (the example to follow) | Kotlin (to change) |
|---|---|---|
| State, order, saving | `packages/core/src/table.ts`: `rank`, `setColumnPinned`, `getState`, `setState` | `core/.../Table.kt`: `shownColumns`, "columns", `save`, `restore` |
| What a header says | `HeaderView.pin` in `packages/core/src/types.ts` | `Header` in `core/.../Types.kt` |
| Where cells stick | `packages/dom/src/pin.ts` | `Grid` in `compose/.../Rows.kt` |
| The columns menu | `syncColumns` in `packages/dom/src/mount.ts` | `ColumnSheet` in `compose/.../Columns.kt` |
| Words, icon | `packages/dom/src/messages.ts` (`pin`), `icons.ts` | `compose/.../Texts.kt`, `Icons.kt` |
| Excel | `packages/core/src/xlsx.ts` | new `core/.../Xlsx.kt` |
| Tests | `packages/core/test/edit.test.ts`, `packages/dom/test/edit.test.ts` | `core/src/test`, `compose/src/androidTest` |

The Kotlin paths start at `packages/kotlin`.

## Step 1: pinned columns in the core

1. `Table` keeps `pinned: MutableMap<String, Pin>`, filled from the definition.
2. `setColumnPinned(column, pin: Pin?)` and `columnPin(column): Pin?`. An unknown column throws, as in `setColumnHidden`.
3. `shownColumns()` sorts by group: start, the others, end. The sort is stable, so each group keeps its own order. `view()` and both exports use it.
4. `Header` gets `pin: Pin? = null` as its last field, and `build()` fills it from the map, not from the definition.
5. `save()` writes `columns.pinned` (`{"no": "start"}`). `restore()` reads it: a known column with `start` or `end` is taken, anything else is left out. A state **without** `pinned` leaves the pins as they are; one with it replaces them all.
6. `columnOrder` stays the order without groups, as the web's `state.order` does. Correct its comment.

Tests: the web test "pinned columns come first and last, keep their order, and are part of the saved state", plus an old saved state without `pinned`, a wrong value in it, and a pinned column that is hidden and shown again.

## Step 2: pinned columns on the screen

Chosen: **keep the one list and move the pinned cells back by the distance scrolled.** The other way, three lists side by side, would need their heights and scrolling kept equal and would split a row in three for a screen reader.

1. `Grid` keeps its `ScrollState` in a variable. A start cell moves by `scroll.value`, an end cell by `scroll.value - scroll.maxValue`. Read both inside `Modifier.offset { }`, so that scrolling only places cells again and does not compose them again. `offset` follows right-to-left by itself.
2. Pinned cells get `zIndex(1f)` and a solid background: the header's colour, the selected row's colour, or the surface. Without it the other cells show through.
3. With a column pinned at the start, the check box column sticks too.
4. When the pinned columns, with the check boxes, take more than 75% of the room, none stick and they scroll with the rest. They keep their place in the order.
5. A thin line stands between the pinned cells and the others, only while something is scrolled under them.
6. **The open field:** a field that takes the focus must not end up under a pinned column. Compose only brings a field inside the scrolling box, and does not know that a pinned column covers part of it. So work out the cell's place from the widths, and scroll by the part that is covered before the field takes the focus.
7. `ColumnSheet` lists every column, the hidden ones too, in the order of the table: `columnOrder` sorted by group with `columnPin`. Since 1 January 2027 a column is dragged by a handle (`Columns.kt`), to any place. Keep a drag, the screen reader's actions and the arrow keys within the column's group, and turn the place in the list into an index in `columnOrder`. The pin button is a toggle that says whether it is on; pressed again it unpins. It pins at the start, as on the web.
8. `Texts.pin(title)`: "Pin Due", in Indonesian "Sematkan Jatuh tempo".

Tests on the emulator, in a new `PinUiTest.kt`:

- after scrolling sideways a pinned start cell and a pinned end cell have the same left edge as before, and another cell has moved
- the same right-to-left
- a tap on a pinned cell's pencil edits that cell, not the one under it
- the check box stays with its row
- above 75% nothing sticks
- pinning in the sheet, moving within the group, and the pin after the phone is turned
- a field next to a pinned column is fully visible when it opens

## Step 3: Excel in the core

1. First rename `CsvRows` to `ExportRows`, since both exports use it. **Do this before the first release on Maven Central:** afterwards it would break apps.
2. Take the rows out of `exportCsv` into one private function that both exports use (shown page, or every matching row; server rows page by page).
3. `suspend fun exportXlsx(rows: ExportRows = ExportRows.PAGE, formatted: Boolean = false, sheet: String = "Data"): ByteArray`, and a public `XLSX_TYPE`.
4. `Xlsx.kt` writes the same six parts as `xlsx.ts`, in the same order, with `java.util.zip.ZipOutputStream` instead of a zip of our own. Give each entry a fixed time, so the same rows always give the same file.
5. Keep every rule of the web version: more than 15 digits stay text, dates before 1 March 1900 stay text, a text is never a formula, characters that XML cannot hold are left out, a cell holds 32,767 characters, the sheet's name has no `\/?*[]:` and at most 31 characters.
6. Read the rows **and every value in them** on the table's own thread, into plain lists; `read` is the app's code and the rows can change. Only then build the file on `Dispatchers.Default`, so that a big table does not freeze the screen.

Tests: the web's Excel test in Kotlin, and **one comparison with the web**: a small script writes `sheet1.xml` with the web code from rows in `spec/data`, the file is kept under `spec/xlsx/`, and a Kotlin test must give the same cells. Leave the column widths out of the comparison, because they depend on each platform's way of writing a date. A check in `npm run check` fails when the kept file no longer matches the web code. The core's tests also run on Android 8 and 16, as now.

## Step 4: the example, the docs and the changelog

- Example app: pin the invoice number, and a "Save Excel" button that uses Android's own "create document" window (`ActivityResultContracts.CreateDocument(XLSX_TYPE)`), which needs no permission. Write the file off the main thread and say so when it fails.
- `scripts/android-example.py`: pin a column in the sheet and take a picture. Leave the system's save window out, because it differs per Android version.
- `packages/kotlin/README.md` (both new parts, and "Not here yet"), `docs/limits.md`, the comment on `Column.pin` in `Types.kt`, the comment on `pin` in `packages/core/src/types.ts` ("web table only"), and `CHANGELOG.md` under Unreleased.

## Order, size and checks

One commit per step, on a branch `kotlin-pin-and-excel`. Steps 1 and 3 are small, step 2 is the big one. Each step stands on its own, so the work can stop after any of them.

- In the session: `./gradlew :plaidgrid-core:test :plaidgrid-compose:assembleRelease` in `packages/kotlin`, and `npm run check`. This needs Java 21, the Android SDK (platform 37.1), and access to `dl.google.com`, `repo.maven.apache.org` and `plugins.gradle.org`.
- The tests on Android need an emulator. When the session has none, GitHub runs them: pushing the branch starts the `ci` and `kotlin` checks, about 4 to 15 minutes, free because the repository is public. **Ask the owner before that push, and before merging into main.**
- By hand afterwards, on a real phone turned sideways or a tablet: scroll with a finger, edit beside a pinned column, and open the saved file in Excel and in Google Sheets.

## What can go wrong

| Risk | What to do |
|---|---|
| Scrolling stutters with many columns | Read the scroll position only inside `offset { }`; compare on a slow phone before and after |
| The ripple of a tapped row is hidden behind the solid pinned cells | Accept it, or draw the ripple on the cells too; decide when seen |
| Excel says the file is damaged | The comparison with the web file catches this early; still open one real file by hand |
| A pinned column breaks a saved view from an older app | The old-state test in step 1 |
