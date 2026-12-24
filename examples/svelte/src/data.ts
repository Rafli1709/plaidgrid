// SPDX-License-Identifier: MIT
// A table definition and 60 invented orders, and a stand-in for a server that answers one page at a time.

import { createTable, localRows } from '@plaidgrid/core';
import type { ServerResponse, TableSpec } from '@plaidgrid/core';

export interface Order {
  no: string;
  customer: string;
  status: 'new' | 'packed' | 'sent';
  ordered: string;
  total: string;
}

export const ordersSpec: TableSpec = {
  v: 1,
  rowId: 'no',
  columns: [
    { id: 'no', title: 'Order', kind: 'text', sortable: true, searchable: true, priority: 1 },
    { id: 'customer', title: 'Customer', kind: 'text', sortable: true, searchable: true, priority: 2, editable: true, required: true },
    { id: 'status', title: 'Status', kind: 'text', allowed: ['new', 'packed', 'sent'], sortable: true, priority: 2 },
    { id: 'ordered', title: 'Ordered', kind: 'date', sortable: true, format: 'date', priority: 3 },
    { id: 'total', title: 'Total', kind: 'decimal', sortable: true, align: 'end', format: 'idr', priority: 2 },
  ],
  filters: [
    { name: 'status', column: 'status', op: 'in' },
    { name: 'from', column: 'ordered', op: 'gte' },
  ],
  sort: { default: '-ordered' },
  paging: { size: 10 },
};

const CUSTOMERS = ['Ana Wijaya', 'Budi Santoso', 'Citra Lestari', 'Dewi Anggraini', 'Eko Prasetyo', 'Fitri Handayani', 'Gita Permata'];
const STATUS = ['new', 'packed', 'sent', 'sent'] as const;

export const makeOrders = (count = 60): Order[] =>
  Array.from({ length: count }, (_, i) => ({
    no: 'A-' + String(1001 + i),
    customer: CUSTOMERS[(i * 5) % CUSTOMERS.length],
    status: STATUS[(i * 3) % STATUS.length],
    ordered: new Date(Date.UTC(2026, 9, 1 + ((i * 7) % 60))).toISOString().slice(0, 10),
    total: String(75000 + ((i * 37) % 50) * 12500),
  }));

/** A server in the page: it waits a little, then answers with one page in the response format. The core does the sorting here;
 *  a real one uses @plaidgrid/server or the PHP package with a database. */
export function standInServer(orders: Order[]) {
  const asked: string[] = [];
  return {
    asked,
    async load(query: string, signal?: AbortSignal): Promise<ServerResponse<Order>> {
      asked.push(query);
      await new Promise((done) => setTimeout(done, 200));
      signal?.throwIfAborted();
      const view = createTable({ spec: ordersSpec, source: localRows(orders), query }).view();
      return { v: 1, rows: view.rows.map((r) => r.row), total: view.total, page: view.page, perPage: view.perPage };
    },
    send(no: string) {
      const order = orders.find((o) => o.no === no);
      if (order) order.status = 'sent';
    },
  };
}
