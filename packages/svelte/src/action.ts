// SPDX-License-Identifier: MIT
// use:plaidTable: the web table drawn into an element of your own.
//
//   <div use:plaidTable={{ spec, rows, caption: 'Invoices' }}></div>

import type { Table } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import type { Mounted, MountOptions } from '@plaidgrid/dom';
import { hold } from './hold.ts';
import type { Held, PlaidTableOptions } from './hold.ts';

export type PlaidTableActionOptions<Row> = MountOptions<Row> & (({ table: Table<Row> } & { spec?: undefined; rows?: undefined }) | ({ table?: undefined } & PlaidTableOptions<Row>));

/** What, when it changes, draws the table again; functions are followed without drawing again. */
const SETTINGS = ['caption', 'messages', 'locale', 'syncUrl', 'selectable', 'filters', 'columnsMenu', 'pageSizes', 'valueLabels', 'unstyled', 'classes', 'cardBelow', 'layout', 'cardHeading', 'fallbackLink', 'editing', 'dragColumns', 'endless'] as const;

const text = (value: unknown): string => JSON.stringify(value, (_key, v: unknown) => (typeof v === 'function' ? 'ƒ' : v)) ?? '';

export function plaidTable<Row>(node: HTMLElement, options: PlaidTableActionOptions<Row>): { update(next: PlaidTableActionOptions<Row>): void; destroy(): void } {
  let now = options;
  let held: Held<Row> | null = now.table ? null : hold(now as PlaidTableOptions<Row>);
  const tableOf = () => now.table ?? held!.table;
  const own = () => text([now.table ? null : now.spec, now.locale, now.render ? Object.keys(now.render) : null, SETTINGS.map((k) => (now as unknown as Record<string, unknown>)[k])]);
  let key = own();
  let mounted: Mounted<Row> = draw();

  function draw(): Mounted<Row> {
    const settings = { ...now } as Record<string, unknown>;
    for (const k of ['table', 'spec', 'rows', 'load', 'source', 'answer', 'read', 'memoryLimit', 'paging', 'query', 'save']) delete settings[k];
    return mount(node, tableOf(), {
      ...(settings as unknown as MountOptions<Row>),
      // the functions of the newest options are called
      canEdit: now.canEdit ? (row, column) => !!now.canEdit?.(row, column) : undefined,
      onEdit: (change) => now.onEdit?.(change),
      onRowActivate: now.onRowActivate ? (row) => now.onRowActivate?.(row) : undefined,
    });
  }

  return {
    update(next) {
      const before = now;
      now = next;
      const nextKey = own();
      const newTable = !next.table && !before.table && (text(next.spec) !== text(before.spec) || next.locale !== before.locale);
      if (next.table !== before.table || newTable) {
        const state = tableOf().getState();
        mounted.destroy();
        if (!before.table) held!.table.destroy();
        held = next.table ? null : hold(next as PlaidTableOptions<Row>);
        if (!next.table) held!.table.setState(state);
        key = own();
        mounted = draw();
        return;
      }
      if (held && next.rows !== undefined) held.setRows(next.rows);
      if (nextKey !== key) {
        key = nextKey;
        mounted.destroy();
        mounted = draw();
      } else if (next.canEdit) mounted.redraw(); // what it answers may have changed
    },
    destroy() {
      mounted.destroy();
      if (!now.table) held!.table.destroy();
    },
  };
}
