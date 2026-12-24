// SPDX-License-Identifier: MIT
// @plaidgrid/svelte: plaidgrid in Svelte. <PlaidTable> (Svelte 5) is the web table as a component, use:plaidTable draws it
// into an element of your own, and createPlaidTable() is the core table as a store.

/// <reference types="svelte" />
import PlaidTableFile from './PlaidTable.svelte';
import type { PlaidTableComponent } from './types.ts';

export const PlaidTable = PlaidTableFile as unknown as PlaidTableComponent;
export type { CellSlot, PlaidTableExports, PlaidTableProps } from './types.ts';
export { plaidTable } from './action.ts';
export type { PlaidTableActionOptions } from './action.ts';
export { createPlaidTable } from './store.ts';
export type { PlaidTableStore } from './store.ts';
export type { PlaidTableOptions } from './hold.ts';
