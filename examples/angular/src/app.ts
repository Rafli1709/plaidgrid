// SPDX-License-Identifier: MIT
// Three ways to use plaidgrid in Angular: the ready-made table with rows from your signal, the same with a server behind it, and
// markup that is all yours.

import { Component, computed, signal } from '@angular/core';
import { PlaidCell, PlaidTable } from '@plaidgrid/angular';
import { createTable, localRows, remoteRows } from '@plaidgrid/core';
import type { Change, RowView } from '@plaidgrid/core';
import { makeOrders, ordersSpec, standInServer } from './data';
import type { Order } from './data';

@Component({
  selector: 'app-root',
  imports: [PlaidTable, PlaidCell],
  templateUrl: './app.html',
})
export class App {
  readonly spec = ordersSpec;
  readonly locale = signal<'en' | 'id'>('en');
  readonly intl = computed(() => (this.locale() === 'id' ? 'id-ID' : 'en-US'));

  // Rows from a signal: change them, and the table keeps its search, sort, page and selection.
  readonly orders = signal<Order[]>(makeOrders());
  readonly opened = signal('');

  add(): void {
    this.orders.update((all) => [{ no: 'A-' + (1001 + all.length), customer: 'Hana Kusuma', status: 'new', ordered: '2026-12-24', total: '99000' }, ...all]);
  }

  pack(no: string): void {
    this.orders.update((all) => all.map((o) => (o.no === no ? { ...o, status: 'packed' } : o)));
  }

  // an edit in the table: here the row in the page is all there is to change. An arrow function, so `this` is this component.
  readonly save = (change: Change<Order>): void => {
    this.orders.update((all) => all.map((o) => (o.no === change.id ? { ...o, ...change.changes } : o)));
  };

  open(row: RowView<Order>): void {
    this.opened.set(row.id);
  }

  // One page at a time from a server.
  private readonly server = standInServer(makeOrders());
  readonly asked = signal(0);
  readonly fromServer = createTable<Order>({
    spec: ordersSpec,
    source: remoteRows<Order>({
      load: (query, signal) => {
        const answer = this.server.load(query, signal);
        this.asked.set(this.server.asked.length);
        return answer;
      },
    }),
    locale: 'en-US',
  });
  readonly serverView = signal(this.fromServer.view());

  send(): void {
    for (const no of this.fromServer.getSelection().ids) this.server.send(no);
    this.fromServer.clearSelection();
    this.fromServer.refresh();
  }

  // No web table: the core, and your own list.
  readonly own = createTable<Order>({ spec: { ...ordersSpec, paging: { size: 5 } }, source: localRows(makeOrders(24)), locale: 'en-US' });
  readonly ownView = signal(this.own.view());

  constructor() {
    this.fromServer.subscribe((view) => this.serverView.set(view));
    this.own.subscribe((view) => this.ownView.set(view));
  }

  language(event: Event): void {
    this.locale.set((event.target as HTMLSelectElement).value as 'en' | 'id');
  }

  search(event: Event): void {
    this.own.setSearch((event.target as HTMLInputElement).value);
  }
}
