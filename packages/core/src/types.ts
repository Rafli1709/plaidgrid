// SPDX-License-Identifier: MIT
// The public types of @plaidgrid/core. A table definition is plain JSON (spec/table.schema.json), read the same way by the
// browser, the Node adapter and the PHP adapter.

export type Kind = 'text' | 'int' | 'decimal' | 'date' | 'bool';
export type Op = 'eq' | 'in' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'starts';
export type Align = 'start' | 'center' | 'end';
export type Format = 'plain' | 'number' | 'decimal2' | 'idr' | 'percent' | 'date';
export type Pin = 'start' | 'end';

export interface ColumnSpec {
  id: string; // 1-64 letters, digits or _, not starting with a digit
  title: string;
  kind: Kind;
  dbColumn?: string; // server only; defaults to id; may be "table.column"
  allowed?: string[]; // text only: the only values a filter accepts
  sortBy?: 'allowed'; // sorts in the order of `allowed`, not by the letters
  sortable?: boolean;
  searchable?: boolean; // part of the search box (text columns only)
  align?: Align;
  format?: Format;
  hidden?: boolean;
  priority?: 1 | 2 | 3; // phone card: 1 = card title, 2 = shown, 3 = behind "More"
  width?: number; // px, web table only
  editable?: boolean; // the visitor may change it; not the row id
  required?: boolean; // an editable column that may not be emptied
  pin?: Pin; // kept at the start or end while the table scrolls sideways
}

export interface FilterSpec {
  name: string; // the query parameter, e.g. "from"
  column: string; // a column id
  op: Op;
}

export interface TableSpec {
  v: 1;
  rowId: string; // a column whose value is unique per row; the sort tie-breaker
  columns: ColumnSpec[];
  search?: { name?: string; maxLength?: number }; // defaults "q", 100
  filters?: FilterSpec[];
  sort?: { default?: string; maxColumns?: number }; // e.g. "-due"; at most 3 columns
  paging?: { size?: number; maxSize?: number }; // defaults 20, 100
}

export interface SortItem {
  column: string;
  desc: boolean;
}

/** A checked, frozen definition with every default filled in. Made by defineTable(). */
export interface DefinedTable {
  readonly v: 1;
  readonly rowId: string;
  readonly columns: readonly Readonly<Required<Pick<ColumnSpec, 'id' | 'title' | 'kind' | 'sortable' | 'searchable' | 'align' | 'format' | 'hidden' | 'editable' | 'required'>> & Pick<ColumnSpec, 'dbColumn' | 'sortBy' | 'priority' | 'width' | 'pin'> & { readonly allowed?: readonly string[] }>[];
  readonly search: { readonly name: string; readonly maxLength: number } | null;
  readonly filters: readonly Readonly<FilterSpec>[];
  readonly sort: { readonly default: readonly Readonly<SortItem>[]; readonly maxColumns: number };
  readonly paging: { readonly size: number; readonly maxSize: number };
  /** The original JSON, checked, for the server adapters. */
  readonly source: Readonly<TableSpec>;
}

export type DefinedColumn = DefinedTable['columns'][number];

export type ProblemCode =
  | 'bad_value'
  | 'not_allowed'
  | 'too_long'
  | 'too_many'
  | 'bad_sort'
  | 'bad_page'
  | 'bad_per_page'
  | 'per_page_capped'
  | 'too_many_rows';

export interface Problem {
  param: string;
  code: ProblemCode;
  reason: string; // for logs; may differ between languages
}

/** What a query asks for, after checking: every value in its normal form. */
export interface QueryState {
  search: string;
  filters: Record<string, string | string[]>;
  sort: SortItem[] | null; // null: the definition's default
  page: number;
  perPage: number;
}

export interface ReadResult {
  state: QueryState;
  problems: Problem[];
}

/** A query as text (`a=1&b=2`, a leading ? is allowed), URLSearchParams, or a plain object such as $_GET or a framework's. */
export type QueryInput = string | URLSearchParams | Record<string, unknown>;

export type PagingMode = 'pages' | 'more';
export type Status = 'ready' | 'loading' | 'error';

export interface HeaderView {
  id: string;
  title: string;
  align: Align;
  sort: 'asc' | 'desc' | null;
  sortIndex: number | null; // 1 for the first sort column
  sortable: boolean;
  kind: Kind;
  width: number | null;
  priority: 1 | 2 | 3;
  pin: Pin | null;
  /** The column is editable and this table can save a change (local rows, or server rows with a save function). */
  editable: boolean;
}

export interface CellView {
  id: string;
  value: unknown;
  text: string;
}

export interface RowView<Row> {
  id: string;
  row: Row;
  cells: CellView[];
  selected: boolean;
}

export interface View<Row> {
  status: Status;
  headers: HeaderView[];
  rows: RowView<Row>[];
  page: number;
  perPage: number;
  pages: number;
  total: number;
  from: number; // first row number shown, 0 when none
  to: number; // last row number shown, 0 when none
  window: (number | '…')[];
  selection: { count: number; page: 'none' | 'some' | 'all'; allMatching: boolean };
  problems: Problem[];
  paging: PagingMode;
  search: string;
  filters: Record<string, string | string[]>;
  error?: string;
}

/** The answer of a server, format v1. */
export interface ServerResponse<Row> {
  v?: 1;
  rows: Row[];
  total: number;
  page: number;
  perPage: number;
  ignored?: { param: string; code: string; reason?: string }[];
}

export interface LocalSource<Row> {
  readonly kind: 'local';
  readonly rows: readonly Row[];
}

export interface RemoteSource<Row> {
  readonly kind: 'remote';
  readonly load: (query: string, signal: AbortSignal | undefined) => Promise<ServerResponse<Row>>;
}

export type Source<Row> = LocalSource<Row> | RemoteSource<Row>;

/** The whole state as JSON, for saved views. */
export interface SavedState {
  v: 1;
  search: string;
  filters: Record<string, string | string[]>;
  sort: string; // "" for the default, else like the query: "-due,client"
  page: number;
  perPage: number;
  paging: PagingMode;
  columns: { order: string[]; hidden: string[]; widths: Record<string, number>; pinned: Record<string, Pin> };
}

export interface CsvOptions {
  rows: 'page' | 'matching';
  formatted?: boolean;
  bom?: boolean;
}

export type EditCode = 'bad_value' | 'not_allowed' | 'too_long' | 'required' | 'not_editable' | 'not_found' | 'save_failed';

export interface EditProblem {
  column: string; // '' when it is about the whole change
  code: EditCode;
  reason: string; // for logs; for save_failed, the message of the error the save function threw
}

/** A change as a server receives it, checked: every value in its normal form (the text a query would hold), or null. */
export interface EditRequest {
  id: string;
  changes: Record<string, string | null>;
  problems: EditProblem[];
}

/** A checked change on its way to be saved: typed values (numbers, booleans, YYYY-MM-DD dates, null) of the changed columns. */
export interface Change<Row> {
  id: string;
  changes: Record<string, unknown>;
  row: Row; // as it was before the change
}

export interface EditResult {
  ok: boolean;
  /** What was saved: the changed values, and whatever else the save function gave back. */
  changes: Record<string, unknown>;
  problems: EditProblem[];
}

/** The visible columns and the raw values of the rows, for an export of your own. */
export interface ExportData {
  columns: DefinedColumn[];
  rows: unknown[][];
}
