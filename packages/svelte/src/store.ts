// SPDX-License-Identifier: MIT
// createPlaidTable(): the core table as a Svelte store, for markup of your own. $store is what the table shows now.

import type { Table, View } from '@plaidgrid/core';
import { hold } from './hold.ts';
import type { PlaidTableOptions } from './hold.ts';

export interface PlaidTableStore<Row> {
  readonly table: Table<Row>;
  /** Svelte's store contract: `$store` is the view, kept up to date. */
  subscribe(run: (view: View<Row>) => void): () => void;
  /** New rows, such as from `$: store.setRows(rows)`; the same rows again change nothing. */
  setRows(rows: readonly Row[]): void;
  destroy(): void;
}

export function createPlaidTable<Row>(options: PlaidTableOptions<Row>): PlaidTableStore<Row> {
  const held = hold(options);
  return {
    table: held.table,
    subscribe(run) {
      run(held.table.view());
      return held.table.subscribe(run);
    },
    setRows: held.setRows,
    destroy: () => held.table.destroy(),
  };
}
