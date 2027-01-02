// SPDX-License-Identifier: MIT
// The public types of plaidgrid's core. A table definition is plain JSON (spec/table.schema.json), read the same way by the
// browser, the Node and PHP adapters and this library.

package io.github.rafli1709.plaidgrid

public enum class Kind(public val wire: String) {
    TEXT("text"), INT("int"), DECIMAL("decimal"), DATE("date"), BOOL("bool");

    override fun toString(): String = wire
}

public enum class Op(public val wire: String) {
    EQ("eq"), IN("in"), GT("gt"), GTE("gte"), LT("lt"), LTE("lte"), CONTAINS("contains"), STARTS("starts");

    override fun toString(): String = wire
}

public enum class Align { START, CENTER, END }

public enum class Format(public val wire: String) {
    PLAIN("plain"), NUMBER("number"), DECIMAL2("decimal2"), IDR("idr"), PERCENT("percent"), DATE("date");

    override fun toString(): String = wire
}

/** The side a column is kept at while a table scrolls sideways. */
public enum class Pin(public val wire: String) {
    START("start"), END("end");

    override fun toString(): String = wire
}

/** What a column sorts by when it does not sort by its values. */
public enum class SortBy(public val wire: String) {
    /** The order of [Column.allowed]. */
    ALLOWED("allowed");

    override fun toString(): String = wire
}

public data class Column(
    val id: String,
    val title: String,
    val kind: Kind,
    val allowed: List<String>? = null,
    val sortable: Boolean = false,
    val searchable: Boolean = false,
    val align: Align = Align.START,
    val format: Format = Format.PLAIN,
    val hidden: Boolean = false,
    /** Phone card: 1 is its title, 2 is shown, 3 is behind "More". Null when the definition leaves it to the screen. */
    val priority: Int? = null,
    /** In dp here, in pixels on the web; null for a width that fits. */
    val width: Double? = null,
    /** A visitor may change the value: see [Table.edit]. Not the row id. */
    val editable: Boolean = false,
    /** An editable column that may not be emptied. */
    val required: Boolean = false,
    /** The side it is kept at from the start, while the table scrolls sideways: see [Table.setColumnPinned]. */
    val pin: Pin? = null,
    /** What it sorts by, when not by its own values: the order of [allowed]. */
    val sortBy: SortBy? = null,
)

public data class Filter(
    /** The query parameter, e.g. "from". */
    val name: String,
    /** A column id. */
    val column: String,
    val op: Op,
)

public data class Search(val name: String, val maxLength: Int)

public data class SortItem(val column: String, val desc: Boolean = false)

/** A checked definition with every default filled in. Made by [defineTable]. */
public class TableSpec internal constructor(
    public val rowId: String,
    public val columns: List<Column>,
    /** Null when no column can be searched. */
    public val search: Search?,
    public val filters: List<Filter>,
    public val defaultSort: List<SortItem>,
    /** How many columns can sort at once. */
    public val maxSort: Int,
    public val pageSize: Int,
    public val maxPageSize: Int,
) {
    public fun column(id: String): Column = requireNotNull(columns.find { it.id == id }) { "No column \"$id\" in this table" }
    public fun filter(name: String): Filter = requireNotNull(filters.find { it.name == name }) { "No filter named \"$name\" in this table" }
}

public enum class ProblemCode(public val wire: String) {
    BAD_VALUE("bad_value"), NOT_ALLOWED("not_allowed"), TOO_LONG("too_long"), TOO_MANY("too_many"), BAD_SORT("bad_sort"), BAD_PAGE("bad_page"),
    BAD_PER_PAGE("bad_per_page"), PER_PAGE_CAPPED("per_page_capped"), TOO_MANY_ROWS("too_many_rows");

    override fun toString(): String = wire
}

/** A part of a query that was left out. */
public data class Problem(
    val param: String,
    val code: ProblemCode,
    /** For logs; may differ between languages. */
    val reason: String = "",
)

/** What a query asks for, after checking: every value in its normal form. */
public data class QueryState(
    val search: String = "",
    /** By filter name: one value, or several for an "in" filter. */
    val filters: Map<String, List<String>> = emptyMap(),
    /** Null: the definition's default. */
    val sort: List<SortItem>? = null,
    val page: Int = 1,
    val perPage: Int,
)

public data class ReadQuery(val state: QueryState, val problems: List<Problem>)

/** Pages with numbers, or one list that grows. */
public enum class PagingMode(public val wire: String) { PAGES("pages"), MORE("more") }

public enum class Status { READY, LOADING, ERROR }

public data class Header(
    val column: Column,
    /** Null when this column does not sort now. */
    val desc: Boolean?,
    /** 1 for the first sort column. */
    val sortIndex: Int?,
    val width: Double?,
    /** The column is editable and this table can save a change: see [Table.edit]. */
    val editable: Boolean = false,
    /** Kept at this side while the table scrolls sideways: see [Table.setColumnPinned]. */
    val pin: Pin? = null,
) {
    val id: String get() = column.id
    val title: String get() = column.title
}

public data class Cell(val id: String, val value: Any?, val text: String)

public data class RowView<Row>(val id: String, val row: Row, val cells: List<Cell>, val selected: Boolean)

public enum class PageSelection { NONE, SOME, ALL }

public data class SelectionView(val count: Int, val page: PageSelection, val allMatching: Boolean)

/** What the screen should show now. */
public data class TableView<Row>(
    val status: Status,
    val headers: List<Header>,
    val rows: List<RowView<Row>>,
    val page: Int,
    val perPage: Int,
    val pages: Int,
    val total: Int,
    /** The first and last row number shown, 0 when none. */
    val from: Int,
    val to: Int,
    /** Page numbers for a pager; null is a gap. */
    val window: List<Int?>,
    val selection: SelectionView,
    val problems: List<Problem>,
    val paging: PagingMode,
    val search: String,
    val filters: Map<String, List<String>>,
    val sort: List<SortItem>,
    val error: Throwable? = null,
)

/** The answer of a server, format v1. [answerFromJson] reads one. */
public data class ServerAnswer<Row>(val rows: List<Row>, val total: Int, val page: Int, val perPage: Int, val ignored: List<Problem> = emptyList())

/** The rows a server action is for: the ids picked one by one, or every row that matches [query] except some ids. */
public data class Selection(val allMatching: Boolean, val ids: List<String>, val except: List<String>, val query: String)

public enum class EditCode(public val wire: String) {
    BAD_VALUE("bad_value"), NOT_ALLOWED("not_allowed"), TOO_LONG("too_long"), REQUIRED("required"), NOT_EDITABLE("not_editable"),
    NOT_FOUND("not_found"), SAVE_FAILED("save_failed");

    override fun toString(): String = wire
}

/** What is wrong with a change. */
public data class EditProblem(
    /** Empty when it is about the whole change. */
    val column: String,
    val code: EditCode,
    /** For logs, and may differ between languages; for [EditCode.SAVE_FAILED], the message of what the save function threw. */
    val reason: String = "",
)

/** A change as a server receives it, checked: every value in its normal form (the text a query would hold), or null. */
public data class EditRequest(val id: String, val changes: Map<String, String?>, val problems: List<EditProblem>)

/** A checked change on its way to be saved. */
public data class Change<Row>(
    val id: String,
    /** The new values of the changed columns, each in the type the rows hold; null empties the cell. */
    val changes: Map<String, Any?>,
    /** As it was before the change. */
    val row: Row,
)

public data class EditResult(
    val ok: Boolean,
    /** What was saved: the changed values, and whatever else the save function gave back. */
    val changes: Map<String, Any?> = emptyMap(),
    val problems: List<EditProblem> = emptyList(),
)
