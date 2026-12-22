// SPDX-License-Identifier: MIT
// enhance(): a table a server page printed gets sorting, search and paging, and keeps its own cell markup.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enhance } from '@plaidgrid/dom';
import type { TableSpec } from '@plaidgrid/core';
import { $, click, page, texts } from './helpers.ts';

const spec: TableSpec = {
  v: 1,
  rowId: 'no',
  columns: [
    { id: 'no', title: 'No.', kind: 'text', sortable: true, searchable: true, priority: 1 },
    { id: 'client', title: 'Client', kind: 'text', sortable: true, searchable: true },
    { id: 'due', title: 'Due', kind: 'date', sortable: true, format: 'date' },
    { id: 'amount', title: 'Amount', kind: 'decimal', sortable: true, align: 'end' },
    { id: 'paid', title: 'Paid', kind: 'bool' },
  ],
  filters: [{ name: 'paid', column: 'paid', op: 'eq' }],
  sort: { default: 'no' },
  paging: { size: 2 },
};

function printed() {
  const p = page();
  // test markup, as a PHP page would print it
  p.doc.body.innerHTML = `
    <table class="invoices">
      <caption>Invoices</caption>
      <thead><tr><th data-pg-col="no">No.</th><th data-pg-col="client">Client</th><th data-pg-col="due">Due</th><th data-pg-col="amount">Amount</th><th data-pg-col="paid">Paid</th><th>Actions</th></tr></thead>
      <tbody>
        <tr data-pg-id="INV-3"><td><a href="/invoices/3">INV-3</a></td><td>Cahya</td><td data-pg-value="2026-03-01">1 Mar 2026</td><td data-pg-value="900.5">Rp900,50</td><td>no</td><td><a href="/invoices/3/edit">Edit</a></td></tr>
        <tr data-pg-id="INV-1"><td><a href="/invoices/1">INV-1</a></td><td>Ayu</td><td data-pg-value="2026-01-10">10 Jan 2026</td><td data-pg-value="10">Rp10,00</td><td>yes</td><td></td></tr>
        <tr data-pg-id="INV-2"><td><a href="/invoices/2">INV-2</a></td><td>Bima</td><td data-pg-value="">-</td><td data-pg-value="1200">Rp1.200,00</td><td>no</td><td></td></tr>
      </tbody>
    </table>`;
  return { ...p, table: $(p.doc.body, 'table.invoices') as HTMLTableElement };
}

test('reads the printed rows, hides the printed table and keeps each cell’s own markup', () => {
  const { doc, table } = printed();
  const ui = enhance(table, { spec });
  assert.equal(table.hidden, true);
  assert.equal($(ui.element, 'caption').textContent, 'Invoices');
  // sorted by the default "no" and paged by 2
  assert.deepEqual(texts(ui.element, 'tbody tr[data-pg-id] th'), ['INV-1', 'INV-2']);
  const link = $(ui.element, 'tbody tr th a') as HTMLAnchorElement;
  assert.equal(link.getAttribute('href'), '/invoices/1');
  assert.equal($(ui.element, '.pg-status').textContent, '1–2 of 3');
  // a column without data-pg-col is left out
  assert.equal(ui.element.querySelectorAll('thead th[data-pg-col]').length, 5);
  void doc;
});

test('sorts by data-pg-value, not the printed text', () => {
  const { table } = printed();
  const ui = enhance(table, { spec });
  click($(ui.element, 'th[data-pg-col="amount"] button'));
  assert.deepEqual(texts(ui.element, 'tbody tr[data-pg-id] th'), ['INV-1', 'INV-3']);
  click($(ui.element, 'th[data-pg-col="amount"] button'));
  assert.deepEqual(texts(ui.element, 'tbody tr[data-pg-id] th'), ['INV-2', 'INV-3']);
  // an empty date sorts last in both directions
  click($(ui.element, 'th[data-pg-col="due"] button'));
  ui.table.setPageSize(10);
  assert.deepEqual(texts(ui.element, 'tbody tr[data-pg-id] th'), ['INV-1', 'INV-3', 'INV-2']);
});

test('search and a bool filter work on the printed values', () => {
  const { table } = printed();
  const ui = enhance(table, { spec });
  ui.table.setSearch('bim');
  assert.deepEqual(texts(ui.element, 'tbody tr[data-pg-id] th'), ['INV-2']);
  ui.table.setSearch('');
  ui.table.setFilter('paid', true);
  assert.deepEqual(texts(ui.element, 'tbody tr[data-pg-id] th'), ['INV-1']);
});

test('destroy brings the printed table back', () => {
  const { doc, table } = printed();
  const ui = enhance(table, { spec });
  ui.destroy();
  assert.equal(table.hidden, false);
  assert.equal(doc.querySelectorAll('.pg-root').length, 0);
});

test('an unknown data-pg-col is a programming mistake and throws', () => {
  const { table } = printed();
  table.querySelector('th')?.setAttribute('data-pg-col', 'nope');
  assert.throws(() => enhance(table, { spec }), /data-pg-col="nope"/);
});
