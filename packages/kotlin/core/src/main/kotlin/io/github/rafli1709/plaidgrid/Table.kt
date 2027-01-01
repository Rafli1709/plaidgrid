// SPDX-License-Identifier: MIT
// Table: keeps the state and answers one question, what should the screen show now. It never touches the screen, the network or
// files: a remote source's load function does the fetching. Use it from one thread, the main one on Android.

package io.github.rafli1709.plaidgrid

import java.util.Collections
import java.util.IdentityHashMap
import java.util.Locale
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

public sealed class Source<Row>

/** Rows in memory: the table searches, filters, sorts and pages them itself. */
public class LocalRows<Row>(public val rows: List<Row>) : Source<Row>()

/**
 * Rows from a server. [load] gets the query to send, already in its normal form, and gives the answer; it is cancelled as soon as a
 * newer request makes it useless. It runs in [scope], on its dispatcher: do the network work in withContext(Dispatchers.IO).
 */
public class RemoteRows<Row>(public val scope: CoroutineScope, public val load: suspend (query: String) -> ServerAnswer<Row>) : Source<Row>()

/** What an export holds: the rows on the screen, or every row that matches the search and the filters. */
public enum class ExportRows { PAGE, MATCHING }

/**
 * A table over [source]. [read] gives a row's value for a column id; rows that are maps need none. [query] is a starting state, as
 * [toQuery] wrote it. [answer], for server rows only, is the server's answer for that state when it is already here: the table
 * shows it at once and asks for nothing until the state changes. [textOrder] orders text columns of rows in memory.
 *
 * For [edit]: [save] stores a change to the columns the definition marks editable. Rows from a server need it; with rows in memory the
 * table also keeps the new value itself. Throw to refuse: the message is in the answer. A map it gives back, such as a time the server
 * set, goes into the row too; anything else is left alone. [write] gives a copy of a row with new values by column id, each in the
 * type the rows hold; rows that are maps need none.
 */
public class Table<Row>(
    public val spec: TableSpec,
    source: Source<Row>,
    /** The locale the cells are formatted with. */
    public val locale: Locale = Locale.getDefault(),
    query: String = "",
    paging: PagingMode = PagingMode.PAGES,
    answer: ServerAnswer<Row>? = null,
    private val memoryLimit: Int = 20000,
    private val textOrder: Comparator<String> = NaturalOrder,
    private val save: (suspend (change: Change<Row>) -> Any?)? = null,
    private val write: ((row: Row, changes: Map<String, Any?>) -> Row)? = null,
    private val read: (row: Row, column: String) -> Any? = { row, column -> (row as? Map<*, *>)?.get(column) },
) {
    private class RemoteData<Row>(
        /** The query on page 1: the rows of MORE paging belong to it. */
        val key: String?,
        val pages: MutableMap<Int, List<Row>>,
        /** The pages shown, first to last: old rows stay while a new load runs or after it fails. */
        var first: Int,
        var last: Int,
        val total: Int,
        val ignored: List<Problem>,
    )

    /** Changes to one row are saved one after another. */
    private class Turn(val lock: Mutex = Mutex(), var waiting: Int = 0)

    private val remote = source as? RemoteRows<Row>
    private val canSave = remote == null || save != null
    private var rows: List<Row> = (source as? LocalRows<Row>)?.rows.orEmpty()
    private val formatters = spec.columns.associate { it.id to formatter(it, locale) }

    private var state: QueryState
    private var problems: List<Problem>
    private var mode = paging
    private var order = spec.columns.map { it.id }
    private val hidden = spec.columns.filter { it.hidden }.map { it.id }.toMutableSet()
    private val widths = LinkedHashMap<String, Double>().also { w -> for (c in spec.columns) if (c.width != null) w[c.id] = c.width }
    private val pinned = LinkedHashMap<String, Pin>().also { p -> for (c in spec.columns) if (c.pin != null) p[c.id] = c.pin }

    private val picked = LinkedHashSet<String>()
    private val except = LinkedHashSet<String>()
    private var allMatching = false

    private val listeners = LinkedHashSet<(TableView<Row>) -> Unit>()
    private var destroyed = false
    private var shown: TableView<Row>? = null
    private var found: MutableList<Row>? = null

    /** Edited rows in memory, by the caller's row they replace: that one is not changed, and a new row from the caller wins. */
    private val edited = IdentityHashMap<Row, Row>()
    private val saving = HashMap<String, Turn>()

    private var status = if (remote != null) Status.LOADING else Status.READY
    private var error: Throwable? = null
    private var data = RemoteData<Row>(null, HashMap(), 1, 0, 0, emptyList())
    private var running: Job? = null
    private var idle = CompletableDeferred<Unit>()

    init {
        val r = readQuery(spec, query)
        state = r.state
        problems = r.problems
        if (answer != null) {
            require(remote != null) { "answer is for server rows (RemoteRows) only" }
            check(answer)
            state = state.copy(page = answer.page.coerceIn(1, PAGE_MAX), perPage = answer.perPage)
            data = RemoteData(dataKey(), hashMapOf(state.page to answer.rows), state.page, state.page, answer.total, answer.ignored)
            status = Status.READY
        } else if (remote != null) startLoad()
    }

    // ----- rows in memory -----

    private fun matching(): List<Row> = found ?: rows.map(::latest).filterTo(ArrayList(), matcher(spec, state, read)).also {
        it.sortWith(comparator(spec, state.sort, read, textOrder))
        found = it
    }

    private fun latest(row: Row): Row = edited[row] ?: row

    /** Shows other rows, for rows in memory; the state stays. */
    public fun setRows(rows: List<Row>) {
        check(remote == null) { "setRows is for rows in memory" }
        this.rows = rows
        found = null
        if (edited.isNotEmpty()) edited.keys.retainAll(Collections.newSetFromMap(IdentityHashMap<Row, Boolean>()).also { it.addAll(rows) })
        changedView()
    }

    // ----- rows from a server -----

    private fun dataKey(): String = writeQuery(spec, state.copy(page = 1))

    private fun startLoad() {
        val source = remote ?: return
        if (destroyed) return
        stopLoad()
        status = Status.LOADING
        error = null
        val job = source.scope.launch(start = CoroutineStart.LAZY) {
            try {
                load(source)
                status = Status.READY
            } catch (e: Exception) {
                // Cancelled by this table or with its scope; a timeout inside the load is an error like any other.
                if (e is CancellationException && !isActive) throw e
                status = Status.ERROR
                error = e
            }
            settle()
        }
        running = job
        // A scope that ends takes the load with it: nobody should wait for it for ever.
        job.invokeOnCompletion { if (it != null && running === job) idle.complete(Unit) }
        changedView()
        job.start()
    }

    private fun stopLoad() {
        val old = running
        running = null // first, so that nobody who waits takes the old load's end for the new one's
        old?.cancel()
    }

    private fun settle() {
        running = null
        changedView()
        idle.complete(Unit)
        idle = CompletableDeferred()
    }

    private suspend fun load(source: RemoteRows<Row>) {
        val start = state
        val more = mode == PagingMode.MORE
        val key = dataKey()
        val keep: MutableMap<Int, List<Row>> = if (key == data.key && more) data.pages else HashMap()
        var page = start.page
        var answer: ServerAnswer<Row>? = null
        suspend fun ask(n: Int): ServerAnswer<Row> {
            val a = source.load(writeQuery(spec, start.copy(page = n)))
            coroutineContext.ensureActive()
            check(a)
            keep[n] = a.rows
            return a
        }
        for (n in if (more) 1..page else page..page) {
            if (n in keep && n != page) continue
            val a = ask(n)
            answer = a
            val pages = pageCount(a.total, a.perPage)
            if (a.page > pages && a.total > 0) {
                // The page lies past the end: ask once more for the last page.
                page = pages
                answer = ask(pages)
                break
            }
        }
        val a = answer!!
        page = a.page.coerceIn(1, PAGE_MAX)
        state = state.copy(page = page, perPage = a.perPage)
        keep.keys.retainAll { if (more) it <= page else it == page }
        data = RemoteData(key, keep, if (more) 1 else page, page, a.total, a.ignored)
    }

    /** Whether every page the state shows is already held for the same query, so nothing needs to be asked again. */
    private fun held(): Boolean = status != Status.ERROR && data.key == dataKey() && (firstPage()..state.page).all { it in data.pages }

    private fun firstPage(): Int = if (mode == PagingMode.MORE) 1 else state.page

    /**
     * After a change of the query: show it (rows in memory) or load it. Pages already held are shown without asking the server. Only a
     * search, a filter or a sort ([again]) works out the rows in memory again: an edited row keeps its place on every page until then.
     */
    private fun changed(reload: Boolean = true, again: Boolean = reload) {
        if (again) found = null
        if (remote == null || !reload || destroyed) return changedView()
        if (!held()) return startLoad()
        stopLoad() // a load still running is for another state
        status = Status.READY
        data.first = firstPage()
        data.last = state.page
        settle()
    }

    // ----- the view -----

    /** What the screen should show now. */
    public fun view(): TableView<Row> = shown ?: build().also { shown = it }

    private fun idOf(row: Row): String = idText(read(row, spec.rowId))

    private fun idText(value: Any?): String = when (value) {
        null -> ""
        is Number -> numberText(value) ?: value.toString()
        else -> value.toString()
    }

    private fun build(): TableView<Row> {
        val extra = ArrayList<Problem>()
        val total: Int
        val list: List<Row>
        val first: Int
        if (remote == null) {
            val all = matching()
            total = all.size
            state = state.copy(page = minOf(state.page, pageCount(total, state.perPage)))
            first = firstPage()
            list = all.subList(minOf((first - 1) * state.perPage, total), minOf(state.page.toLong() * state.perPage, total.toLong()).toInt())
            if (rows.size > memoryLimit) extra.add(Problem("source", ProblemCode.TOO_MANY_ROWS, "more than $memoryLimit rows in memory: use server data"))
        } else {
            total = data.total
            first = data.first
            list = (data.first..data.last).flatMap { data.pages[it].orEmpty() }
            for (p in data.ignored) if (problems.none { it.param == p.param && it.code == p.code }) extra.add(p)
        }
        val pages = pageCount(total, state.perPage)
        val columns = shownColumns()
        val sort = state.sort ?: spec.defaultSort
        val editing = canSave && (write != null || list.all { it is Map<*, *> })
        val views = list.map { row ->
            val id = idOf(row)
            RowView(id, row, columns.map { c -> read(row, c.id).let { Cell(c.id, it, formatters.getValue(c.id)(it)) } }, isSelected(id))
        }
        val on = views.count { it.selected }
        val from = (first - 1) * state.perPage + 1
        return TableView(
            status = status,
            headers = columns.map { c ->
                val at = sort.indexOfFirst { it.column == c.id }
                Header(c, if (at < 0) null else sort[at].desc, if (at < 0) null else at + 1, widths[c.id], c.editable && editing, pinned[c.id])
            },
            rows = views,
            page = state.page,
            perPage = state.perPage,
            pages = pages,
            total = total,
            from = if (views.isEmpty()) 0 else from,
            to = if (views.isEmpty()) 0 else from + views.size - 1,
            window = pageWindow(minOf(state.page, pages), pages),
            selection = SelectionView(
                count = if (allMatching) maxOf(0, total - except.size) else picked.size,
                page = if (on == 0) PageSelection.NONE else if (on == views.size) PageSelection.ALL else PageSelection.SOME,
                allMatching = allMatching,
            ),
            problems = problems + extra,
            paging = mode,
            search = state.search,
            filters = state.filters,
            sort = sort,
            error = error,
        )
    }

    /** The columns shown, in the order on the screen: pinned at the start, then the others, then pinned at the end. */
    private fun shownColumns(): List<Column> = order.filter { it !in hidden }.sortedBy { if (pinned[it] == Pin.START) 0 else if (pinned[it] == Pin.END) 2 else 1 }.map { spec.column(it) }

    private fun changedView() {
        shown = null
        if (listeners.isEmpty()) return
        val v = view()
        for (l in listeners.toList()) l(v)
    }

    /** Calls [listener] with the new view after every change. The answer stops it. */
    public fun subscribe(listener: (TableView<Row>) -> Unit): () -> Unit {
        listeners.add(listener)
        return { listeners.remove(listener) }
    }

    // ----- search, sort, filters -----

    private fun setProblem(param: String, problem: Problem?) {
        problems = problems.filter { it.param != param } + listOfNotNull(problem)
    }

    private fun dropAllMatching() {
        allMatching = false
        except.clear()
    }

    /** Searches the searchable columns; a text that is too long is reported in [TableView.problems] and searches for nothing. */
    public fun setSearch(text: String) {
        val search = checkNotNull(spec.search) { "This table has no searchable column" }
        val r = readSearch(spec, listOf(text))
        setProblem(search.name, r.problem)
        if (r.value == state.search) return changed(false)
        state = state.copy(search = r.value, page = 1)
        dropAllMatching()
        changed()
    }

    /** One tap on a header: ascending, descending, then the default again. With [add], the other sort columns stay. */
    public fun sortBy(column: String, add: Boolean = false) {
        require(spec.column(column).sortable) { "The column \"$column\" is not sortable" }
        val base = (if (add) state.sort ?: spec.defaultSort else state.sort?.takeIf { it.size == 1 && it[0].column == column }.orEmpty()).toMutableList()
        val at = base.indexOfFirst { it.column == column }
        when {
            at >= 0 && base[at].desc -> base.removeAt(at)
            at >= 0 -> base[at] = SortItem(column, true)
            base.size >= spec.maxSort -> return
            else -> base.add(SortItem(column))
        }
        setSort(base)
    }

    /** Sorts by these columns, the first one first; an empty list is the default sort. */
    public fun setSort(sort: List<SortItem>) {
        require(sort.isEmpty() || parseSort(sortText(sort), spec.columns, spec.maxSort) == sort) { "The sort must name sortable columns, at most ${spec.maxSort}, each once" }
        state = state.copy(sort = sort.toList().takeIf { it.isNotEmpty() && it != spec.defaultSort }, page = 1)
        setProblem("sort", null)
        changed()
    }

    /** Sets a filter: a text, number, date or boolean, or a list of them for an "in" filter. Null takes it off. */
    public fun setFilter(name: String, value: Any?): Unit = setFilters(mapOf(name to value))

    /** Sets several filters at once, as a filter form does, with one request at most; the ones not named stay as they are. */
    public fun setFilters(values: Map<String, Any?>) {
        val before = state.filters
        for ((name, value) in values) {
            val filter = spec.filter(name)
            val r = readFilter(spec, filter, texts(filter, value))
            setProblem(name, r.problem)
            state = state.copy(filters = if (r.value == null) state.filters - name else state.filters + (name to r.value))
        }
        if (state.filters == before) return changed(false)
        state = state.copy(page = 1)
        dropAllMatching()
        changed()
    }

    private fun texts(filter: Filter, value: Any?): List<String> {
        fun text(v: Any?): String = if (v is Number) numberText(v) ?: v.toString() else v.toString()
        return when (value) {
            null -> emptyList()
            // A list goes as repeated values, so an item that holds a comma is not split; one item gets a blank second value.
            is Collection<*> -> value.map { text(it) }.let { if (filter.op == Op.IN && it.size == 1) it + "" else it }
            else -> listOf(text(value))
        }
    }

    public fun clearFilters() {
        problems = problems.filter { p -> spec.filters.none { it.name == p.param } }
        if (state.filters.isEmpty()) return changed(false)
        state = state.copy(filters = emptyMap(), page = 1)
        dropAllMatching()
        changed()
    }

    // ----- editing -----

    /**
     * Checks new values by column id, saves them and shows them in the row, which stays where it is until the next search, filter or
     * sort. A wrong value is never thrown: nothing is saved and [EditResult.problems] says why. A value that is there already is not saved.
     * Whether someone may change the row is for your server to check.
     */
    public suspend fun edit(id: String, changes: Map<String, Any?>): EditResult {
        for (column in changes.keys) require(spec.column(column).editable) { "The column \"$column\" is not editable" }
        check(canSave) { "Editing rows from a server needs save" }
        if (changes.isEmpty()) return EditResult(true)
        val turn = saving.getOrPut(id) { Turn() }
        turn.waiting++
        try {
            return turn.lock.withLock { editRow(id, changes) }
        } finally {
            if (--turn.waiting == 0) saving.remove(id)
        }
    }

    private suspend fun editRow(id: String, input: Map<String, Any?>): EditResult {
        fun no(column: String, code: EditCode, reason: String) = EditResult(false, problems = listOf(EditProblem(column, code, reason)))
        val row = rowsHeld().firstOrNull { idOf(it) == id } ?: return no("", EditCode.NOT_FOUND, "no such row")
        check(write != null || row is Map<*, *>) { "Editing rows that are not maps needs write" }
        if (remote == null) matching() // the order as it is now, before a value in it changes
        val request = checkChanges(spec, id, input)
        if (request.problems.isNotEmpty()) return EditResult(false, problems = request.problems)
        val changes = LinkedHashMap<String, Any?>()
        for ((column, value) in request.changes) {
            val kind = spec.column(column).kind
            val before = read(row, column)
            if (!sameValue(kind, before, value)) changes[column] = typedValue(kind, value, if (isEmpty(before)) example(column) else before)
        }
        if (changes.isEmpty()) return EditResult(true)
        try {
            written(row, changes) // before it is saved: a row that cannot hold the value, such as 3000000000 for an Int, refuses it here
        } catch (e: RuntimeException) {
            return no(changes.keys.singleOrNull().orEmpty(), EditCode.BAD_VALUE, "the row cannot hold it: ${e.message}")
        }
        val more = try {
            save?.invoke(Change(id, changes.toMap(), row))
        } catch (e: Exception) {
            // Cancelled with whoever asked for the edit; a timeout inside the save is a refusal like any other.
            if (e is CancellationException && !coroutineContext.isActive) throw e
            return no("", EditCode.SAVE_FAILED, e.message ?: e.toString())
        }
        for ((key, value) in more as? Map<*, *> ?: emptyMap<Any, Any>()) if (key is String) changes[key] = value
        if (spec.rowId in changes && idText(changes[spec.rowId]) != id) changes.remove(spec.rowId) // an edit never moves a row to another id
        if (destroyed) return EditResult(true, changes)
        put(id, changes)
        // A load that was running may have read the server before this change.
        if (running != null) startLoad() else changedView()
        return EditResult(true, changes)
    }

    /** Every row the table has now, with the edits. */
    private fun rowsHeld(): Sequence<Row> = if (remote == null) rows.asSequence().map(::latest) else data.pages.values.asSequence().flatten()

    /** A value that another row has in this column, to see its type when the edited cell is empty. */
    private fun example(column: String): Any? = rowsHeld().map { read(it, column) }.firstOrNull { !isEmpty(it) }

    @Suppress("UNCHECKED_CAST")
    private fun written(row: Row, changes: Map<String, Any?>): Row = if (write != null) write(row, changes) else (row as Map<String, Any?> + changes) as Row

    private fun put(id: String, changes: Map<String, Any?>) {
        if (remote != null) {
            for ((page, list) in data.pages) if (list.any { idOf(it) == id }) data.pages[page] = list.map { if (idOf(it) == id) written(it, changes) else it }
            return
        }
        for (original in rows) {
            if (idOf(original) != id) continue
            val now = latest(original)
            var next = written(now, changes)
            // The save function may have written the change into the caller's own row already, or the edits are all taken back.
            val same = changes.keys.all { key -> spec.columns.any { it.id == key } } && spec.columns.all { read(original, it.id) == read(next, it.id) }
            if (same) {
                next = original
                edited.remove(original)
            } else edited[original] = next
            val list = found ?: continue
            val at = list.indexOfFirst { it === now }
            if (at >= 0) list[at] = next
        }
    }

    // ----- pages -----

    public fun goToPage(page: Int) {
        val r = readPage(listOf(page.toString()))
        setProblem("page", r.problem)
        state = state.copy(page = r.value)
        changed(again = false)
    }

    public fun setPageSize(rows: Int) {
        val r = readPerPage(spec, listOf(rows.toString()))
        setProblem("per_page", r.problem)
        state = state.copy(perPage = r.value, page = 1)
        changed(again = false)
    }

    public fun setPagingMode(mode: PagingMode) {
        if (mode == this.mode) return
        this.mode = mode
        changed(again = false)
    }

    /** With MORE paging: adds the next page to the list. False when there is none. */
    public fun loadMore(): Boolean {
        if (mode != PagingMode.MORE || state.page >= view().pages) return false
        state = state.copy(page = state.page + 1)
        changed(again = false)
        return true
    }

    // ----- selection, by row id -----

    public fun select(ids: Collection<String>) {
        except.removeAll(ids.toSet())
        picked.addAll(ids)
        changedView()
    }

    public fun unselect(ids: Collection<String>) {
        if (allMatching) except.addAll(ids)
        picked.removeAll(ids.toSet())
        changedView()
    }

    public fun selectPage(): Unit = select(view().rows.map { it.id })

    /** Every row that matches the search and filters, on every page. */
    public fun selectAllMatching() {
        allMatching = true
        except.clear()
        changedView()
    }

    public fun clearSelection() {
        dropAllMatching()
        picked.clear()
        changedView()
    }

    public fun isSelected(id: String): Boolean = if (allMatching) id !in except else id in picked

    /** For an action on the server: the ids picked one by one, or all matching rows except some ids. */
    public fun selection(): Selection = Selection(allMatching, picked.toList(), except.toList(), writeQuery(spec, state.copy(page = 1, perPage = spec.pageSize)))

    // ----- columns -----

    /**
     * Every column, the hidden ones included, in the order that [moveColumn] changes. Pins are not in it: on the screen the columns pinned
     * at the start come first and those pinned at the end last, each group in this order. See [columnPin].
     */
    public val columnOrder: List<String> get() = order

    public fun isColumnHidden(column: String): Boolean = column in hidden

    public fun setColumnHidden(column: String, hidden: Boolean) {
        spec.column(column)
        if (hidden) this.hidden.add(column) else this.hidden.remove(column)
        changedView()
    }

    public fun moveColumn(column: String, toIndex: Int) {
        spec.column(column)
        order = (order - column).toMutableList().apply { add(toIndex.coerceIn(0, size), column) }
        changedView()
    }

    public fun setColumnWidth(column: String, width: Double) {
        spec.column(column)
        require(width > 0 && !width.isInfinite()) { "A width must be a number above 0" }
        widths[column] = width
        changedView()
    }

    /** Keeps a column at the start or the end while the table scrolls sideways; null lets it scroll again. Its place in [columnOrder] stays. */
    public fun setColumnPinned(column: String, pin: Pin?) {
        spec.column(column)
        if (pin == null) pinned.remove(column) else pinned[column] = pin
        changedView()
    }

    /** The side a column is pinned at now, or null. */
    public fun columnPin(column: String): Pin? = pinned[spec.column(column).id]

    // ----- saving and reading the state -----

    /** The whole state as JSON, for saved views and for keeping it when Android stops the app: the same JSON as the web table's getState(). */
    public fun save(): String = Json.write(
        mapOf(
            "v" to 1,
            "search" to state.search,
            "filters" to state.filters.mapValues { (name, v) -> if (spec.filter(name).op == Op.IN) v else v.first() },
            "sort" to sortText(state.sort.orEmpty()),
            "page" to state.page,
            "perPage" to state.perPage,
            "paging" to mode.wire,
            "columns" to mapOf("order" to order, "hidden" to order.filter { it in hidden }, "widths" to widths, "pinned" to pinned.mapValues { it.value.wire }),
        ),
    )

    /** Takes back what [save] or the web table's getState() gave. Every part is checked like a query; one that no longer fits is left out. */
    public fun restore(saved: String) {
        val s = Json.parse(saved) as? Map<*, *> ?: emptyMap<Any, Any>()
        val input = HashMap<String, Any?>()
        if (spec.search != null && s["search"] is String) input[spec.search.name] = s["search"]
        val filters = s["filters"] as? Map<*, *> ?: emptyMap<Any, Any>()
        for (f in spec.filters) if (f.name in filters) {
            val v = filters[f.name]
            input[f.name] = if (v is List<*> && v.size == 1) v + "" else v
        }
        if (s["sort"] is String) input["sort"] = s["sort"]
        if ("page" in s) input["page"] = s["page"]
        if ("perPage" in s) input["per_page"] = s["perPage"]
        PagingMode.entries.find { it.wire == s["paging"] }?.let { mode = it }
        (s["columns"] as? Map<*, *>)?.let { c ->
            val known = spec.columns.map { it.id }
            (c["order"] as? List<*>)?.let { o -> order = (o.filterIsInstance<String>().filter { it in known } + known).distinct() }
            (c["hidden"] as? List<*>)?.let { h ->
                hidden.clear()
                hidden.addAll(h.filterIsInstance<String>().filter { it in known })
            }
            (c["widths"] as? Map<*, *>)?.let { w ->
                widths.clear()
                for ((id, v) in w) if (id is String && id in known && v is Number && v.toDouble() > 0) widths[id] = v.toDouble()
            }
            // A state from before there were pins has none of this, and leaves them as they are.
            (c["pinned"] as? Map<*, *>)?.let { p ->
                pinned.clear()
                for ((id, v) in p) if (id is String && id in known) Pin.entries.find { it.wire == v }?.let { pinned[id] = it }
            }
        }
        apply(readQuery(spec, input))
    }

    /** The state as a query in its normal form, for a link or a request. */
    public fun toQuery(): String {
        if (remote == null) view() // moves a page past the end to the last page first
        return writeQuery(spec, state)
    }

    public fun fromQuery(query: String): Unit = apply(readQuery(spec, query))

    private fun apply(r: ReadQuery) {
        val same = r.state.search == state.search && r.state.filters == state.filters
        if (!same) dropAllMatching()
        val again = !same || r.state.sort != state.sort
        state = r.state
        problems = r.problems
        changed(again = again)
    }

    // ----- the rest -----

    /** Loads the rows again, or sorts and filters rows in memory again after they changed. */
    public fun refresh() {
        found = null
        if (remote == null) return changedView()
        data = RemoteData(null, data.pages, data.first, data.last, data.total, data.ignored)
        startLoad()
    }

    /** Gives the view once no load is running: right away for rows in memory. */
    public suspend fun settled(): TableView<Row> {
        while (running?.isActive == true) idle.await()
        return view()
    }

    /**
     * The rows as a CSV file that spreadsheets open safely: a text that would run as a formula gets a leading '. The shown page, or
     * every matching row (server rows are asked for page by page). [formatted] writes the cells as shown, [bom] helps old Excel.
     */
    public suspend fun exportCsv(rows: ExportRows = ExportRows.PAGE, formatted: Boolean = false, bom: Boolean = false): String {
        val columns = shownColumns()
        val values = exported(rows).map { row -> columns.map { c -> read(row, c.id) } }
        return csvText(columns, values, bom) { c, v -> if (formatted) formatters.getValue(c.id)(v) else rawText(c, v) }
    }

    /**
     * The columns shown as an Excel file (.xlsx, media type [XLSX_TYPE]) with real numbers, dates and yes/no values; a text is never a
     * formula. The rows are those of [exportCsv]. [formatted] writes every cell as text, as shown. [sheet] is the sheet's name. The rows
     * are read here, on the table's thread, and the file is made on another one, so a big table does not hold up the screen.
     */
    public suspend fun exportXlsx(rows: ExportRows = ExportRows.PAGE, formatted: Boolean = false, sheet: String = "Data"): ByteArray {
        val columns = shownColumns()
        val values = exported(rows).map { row -> columns.map { read(row, it.id) } }
        return withContext(Dispatchers.Default) { xlsxFile(columns, values, locale, formatted, sheet) }
    }

    private suspend fun exported(rows: ExportRows): List<Row> = if (rows == ExportRows.PAGE) view().rows.map { it.row } else if (remote == null) matching() else loadAll(remote)

    private suspend fun loadAll(source: RemoteRows<Row>): List<Row> {
        val asked = state.copy(perPage = spec.maxPageSize)
        val out = ArrayList<Row>()
        for (page in 1..PAGE_MAX) {
            val a = source.load(writeQuery(spec, asked.copy(page = page)))
            check(a)
            out.addAll(a.rows)
            if (a.rows.isEmpty() || page.toLong() * a.perPage >= a.total) break
        }
        return out
    }

    /** Stops a running load and forgets the listeners. */
    public fun destroy() {
        destroyed = true
        listeners.clear()
        running?.cancel()
    }

    private fun check(a: ServerAnswer<Row>) {
        require(a.total >= 0) { "The server answer has a total below 0" }
        require(a.perPage >= 1 && a.page >= 1) { "The server answer has a page or perPage below 1" }
    }
}

/** Reads a server's answer, format v1, with rows as maps. Throws [IllegalArgumentException] when it is not one. */
public fun answerFromJson(json: String): ServerAnswer<Map<String, Any?>> = answerFromJson(json) { it }

/** Reads a server's answer, format v1, making each row with [row]. */
@Suppress("UNCHECKED_CAST")
public fun <Row> answerFromJson(json: String, row: (Map<String, Any?>) -> Row): ServerAnswer<Row> {
    val a = Json.parse(json) as? Map<String, Any?> ?: throw IllegalArgumentException("The server answer is not an object")
    fun whole(key: String): Int = wholeOf(a[key])?.takeIf { it in 0..Int.MAX_VALUE }?.toInt() ?: throw IllegalArgumentException("The server answer has no whole number $key")
    val rows = a["rows"] as? List<*> ?: throw IllegalArgumentException("The server answer has no rows list")
    val ignored = (a["ignored"] as? List<*>).orEmpty().mapNotNull { item ->
        val m = item as? Map<*, *>
        val param = m?.get("param") as? String ?: return@mapNotNull null
        Problem(param, ProblemCode.entries.find { it.wire == m["code"] } ?: ProblemCode.BAD_VALUE, m["reason"] as? String ?: "")
    }
    return ServerAnswer(rows.map { row(it as? Map<String, Any?> ?: throw IllegalArgumentException("A row of the server answer is not an object")) }, whole("total"), whole("page"), whole("perPage"), ignored)
}
