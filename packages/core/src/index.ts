// SPDX-License-Identifier: MIT
// @plaidgrid/core: the headless core of plaidgrid. It decides what a table shows; it never touches the screen, the network or files.

export type {
  Align,
  CellView,
  Change,
  ColumnSpec,
  CsvOptions,
  DefinedColumn,
  DefinedTable,
  EditCode,
  EditProblem,
  EditRequest,
  EditResult,
  ExportData,
  FilterSpec,
  Format,
  HeaderView,
  Kind,
  LocalSource,
  Op,
  PagingMode,
  Pin,
  Problem,
  ProblemCode,
  QueryInput,
  QueryState,
  ReadResult,
  RemoteSource,
  RowView,
  SavedState,
  ServerResponse,
  SortItem,
  Source,
  Status,
  TableSpec,
  View,
} from './types.ts';
export { defineTable, isDefined, TableSpecError } from './define.ts';
export { readQuery, writeQuery } from './query.ts';
export { createTable, localRows, remoteRows } from './table.ts';
export type { Table, TableOptions } from './table.ts';
export { pageCount, pageWindow } from './paging.ts';
export { compareDecimal } from './values.ts';
export { checkEdit, readEdit, EDIT_TEXT_MAX } from './edit.ts';
export type { CheckedEdit } from './edit.ts';
export { rawText } from './format.ts';
