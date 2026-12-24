// SPDX-License-Identifier: MIT
// The types of <PlaidTable>.

import type { Component, Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { CellView, Change, RowView, Table } from '@plaidgrid/core';
import type { Layout, MountOptions } from '@plaidgrid/dom';
import type { PlaidTableOptions } from './hold.ts';

/** What a cell snippet is given. */
export interface CellSlot<Row = any> {
  cell: CellView;
  row: Row;
}

export type PlaidTableProps<Row = any> = Omit<MountOptions<Row>, 'render' | 'onEdit' | 'onRowActivate'> &
  Partial<PlaidTableOptions<Row>> &
  Omit<HTMLAttributes<HTMLDivElement>, keyof MountOptions<Row> | 'children'> & {
    /** A table of your own, such as createPlaidTable(...).table; then the table options are left to it. */
    table?: Table<Row>;
    /** Your own cells by column id, beside the cell_<column> snippets written inside the component. */
    cells?: Partial<Record<string, Snippet<[CellSlot<Row>]>>>;
    /** After a change is stored. */
    onedit?: (change: Change<Row>) => void;
    /** Rows open on a click, only when this is given. */
    onrowactivate?: (row: RowView<Row>) => void;
    [snippet: `cell_${string}`]: Snippet<[CellSlot<Row>]> | undefined;
  };

export interface PlaidTableExports<Row = any> {
  getTable(): Table<Row>;
  getLayout(): Layout | undefined;
  redraw(): void;
}

export type PlaidTableComponent = Component<PlaidTableProps, PlaidTableExports, ''>;
