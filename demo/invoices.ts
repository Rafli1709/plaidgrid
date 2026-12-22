// SPDX-License-Identifier: MIT
// The demo's invoices: a table definition and 133 invented rows, made the same way every time (a seeded random generator).
// Every client name is made up.

import type { TableSpec } from '@plaidgrid/core';

export interface Invoice {
  no: string;
  client: string;
  status: 'draft' | 'sent' | 'paid' | 'late';
  issued: string;
  due: string;
  amount: string;
  monthly: boolean;
  note: string;
}

export const invoicesSpec: TableSpec = {
  v: 1,
  rowId: 'no',
  columns: [
    { id: 'no', title: 'Invoice', kind: 'text', sortable: true, searchable: true, priority: 1 },
    { id: 'client', title: 'Client', kind: 'text', sortable: true, searchable: true, priority: 2 },
    { id: 'status', title: 'Status', kind: 'text', allowed: ['draft', 'sent', 'paid', 'late'], sortable: true, priority: 2 },
    { id: 'issued', title: 'Issued', kind: 'date', sortable: true, format: 'date', priority: 3 },
    { id: 'due', title: 'Due', kind: 'date', sortable: true, format: 'date', priority: 2 },
    { id: 'amount', title: 'Amount', kind: 'decimal', sortable: true, align: 'end', format: 'idr', priority: 2 },
    { id: 'monthly', title: 'Monthly', kind: 'bool', sortable: true, priority: 3 },
    { id: 'note', title: 'Note', kind: 'text', searchable: true, hidden: true, priority: 3 },
  ],
  search: { name: 'q', maxLength: 100 },
  filters: [
    { name: 'status', column: 'status', op: 'in' },
    { name: 'client', column: 'client', op: 'contains' },
    { name: 'due_from', column: 'due', op: 'gte' },
    { name: 'due_to', column: 'due', op: 'lte' },
    { name: 'min_amount', column: 'amount', op: 'gte' },
    { name: 'monthly', column: 'monthly', op: 'eq' },
  ],
  sort: { default: '-issued', maxColumns: 3 },
  paging: { size: 20, maxSize: 100 },
};

const CLIENTS = [
  'Toko Sinar Jaya',
  'CV Maju Bersama',
  'Kopi Pagi Nusantara',
  'Warung Bu Sri',
  'Bengkel Rahayu',
  'Apotek Sehat Selalu',
  'Batik Larasati',
  'Studio Foto Cahaya',
  'Katering Dapur Ibu',
  'Percetakan Pelita',
  'Klinik Gigi Senyum',
  'Toko Buku Pena',
  'Élan Bakery',
];
const NOTES = ['', '', '', 'Paid by transfer', 'Ask for a signed copy', 'Second reminder sent', 'Part of the yearly contract', 'Discount 10%'];

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function day(base: Date, plus: number): string {
  const d = new Date(base.getTime() + plus * 86400000);
  return d.toISOString().slice(0, 10);
}

export function makeInvoices(count = 133): Invoice[] {
  const random = seeded(2026);
  const start = new Date(Date.UTC(2026, 0, 2));
  const today = Date.UTC(2026, 11, 22);
  const out: Invoice[] = [];
  for (let i = 1; i <= count; i++) {
    const issued = day(start, Math.floor(((i - 1) * 355) / count) + Math.floor(random() * 3));
    const due = day(new Date(issued + 'T00:00:00Z'), [14, 30, 30, 45][Math.floor(random() * 4)]);
    const r = random();
    let status: Invoice['status'] = r < 0.55 ? 'paid' : r < 0.85 ? 'sent' : 'draft';
    if (status === 'sent' && Date.parse(due + 'T00:00:00Z') < today) status = 'late';
    const amount = (Math.round(random() * 400) * 25000 + 150000).toString();
    out.push({
      no: 'INV-2026-' + String(i).padStart(4, '0'),
      client: CLIENTS[Math.floor(random() * CLIENTS.length)],
      status,
      issued,
      due,
      amount,
      monthly: random() < 0.3,
      note: NOTES[Math.floor(random() * NOTES.length)],
    });
  }
  return out;
}
