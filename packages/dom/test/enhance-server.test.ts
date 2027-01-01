// SPDX-License-Identifier: MIT
// enhance() over a table the server paged: the printed page is shown without asking for it again, and every later change asks
// the server, in the table and in the card layout. If a load fails, a link reaches the same view as the page the server prints.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enhance } from '@plaidgrid/dom';
import { createTable, defineTable, localRows, readQuery } from '@plaidgrid/core';
import type { ServerResponse, TableSpec } from '@plaidgrid/core';
import { $, click, page, texts } from './helpers.ts';

const spec: TableSpec = {
  v: 1,
  rowId: 'no',
  columns: [
    { id: 'no', title: 'No.', kind: 'text', sortable: true, searchable: true, priority: 1 },
    { id: 'client', title: 'Client', kind: 'text', sortable: true, searchable: true },
    { id: 'amount', title: 'Amount', kind: 'decimal', sortable: true, align: 'end' },
  ],
  sort: { default: 'no' },
  paging: { size: 2 },
};
type Row = Record<string, unknown>;
const all: Row[] = [
  { no: 'INV-1', client: 'Ayu', amount: '10' },
  { no: 'INV-2', client: 'Bima', amount: '1200' },
  { no: 'INV-3', client: 'Cahya', amount: '900.5' },
  { no: 'INV-4', client: 'Dewi', amount: '75' },
  { no: 'INV-5', client: 'Eka', amount: '300' },
];

/** Answers like the PHP adapter's respond(): one page of the rows the query matches. */
function answer(query: string): ServerResponse<Row> {
  const read = readQuery(spec, query);
  const v = createTable({ spec: defineTable(spec), source: localRows(all), query }).view();
  return { v: 1, rows: read.state.page > v.pages ? [] : v.rows.map((r) => r.row), total: v.total, page: read.state.page, perPage: v.perPage };
}

/** A page as the PHP page prints page `n` of the five rows, with its pager and search form marked as the table's parts. */
function printed(options: { url?: string; n?: number; attrs?: string; fail?: boolean } = {}) {
  const n = options.n ?? 2;
  const p = page(options.url ?? 'https://example.test/invoices?page=' + n);
  const shown = answer(n === 1 ? '' : 'page=' + n).rows;
  const attrs = options.attrs ?? 'data-pg-src="/api/invoices" data-pg-total="5" data-pg-query="' + (n === 1 ? '' : 'page=' + n) + '"';
  // test markup, as a PHP page would print it
  p.doc.body.innerHTML = `
    <form id="find" data-pg-for="invoices"><input name="q"></form>
    <table id="invoices" ${attrs}>
      <caption>Invoices</caption>
      <thead><tr><th data-pg-col="no">No.</th><th data-pg-col="client">Client</th><th data-pg-col="amount">Amount</th></tr></thead>
      <tbody>${shown.map((r) => `<tr data-pg-id="${r.no}"><th><a href="/invoices/${r.no}">${r.no}</a></th><td>${r.client}</td><td data-pg-value="${r.amount}">Rp ${r.amount}</td></tr>`).join('')}</tbody>
    </table>
    <nav data-pg-for="invoices" aria-label="Pages"><a href="?page=1">1</a></nav>`;
  const asked: string[] = [];
  (p.win as unknown as { fetch: unknown }).fetch = async (url: string) => {
    asked.push(url);
    if (options.fail) return { ok: false, status: 500, json: async () => ({}) };
    const q = url.split('?')[1] ?? '';
    return { ok: true, status: 200, json: async () => answer(q) };
  };
  return { ...p, asked, table: $(p.doc.body, '#invoices') as HTMLTableElement };
}

const wait = () => new Promise((r) => setTimeout(r, 0));
const rowsShown = (el: HTMLElement) => texts(el, 'tbody tr[data-pg-id] th');

test('shows the printed page without asking for it, and hides the printed table, pager and form', async () => {
  const { doc, table, asked } = printed();
  const ui = enhance(table, { spec });
  await wait();
  assert.deepEqual(asked, []);
  assert.deepEqual(rowsShown(ui.element), ['INV-3', 'INV-4']);
  assert.equal($(ui.element, '.pg-status').textContent, '3–4 of 5');
  assert.equal($(ui.element, '[aria-current="page"]').textContent, '2');
  assert.equal(table.hidden, true);
  assert.equal(($(doc.body, 'nav[data-pg-for]') as HTMLElement).hidden, true);
  assert.equal(($(doc.body, '#find') as HTMLElement).hidden, true);
  // later pages come as JSON, so a printed cell's markup is not kept on any page: every page looks the same
  assert.equal(ui.element.querySelector('tbody a'), null);
});

test('a pager button asks the server for that page only', async () => {
  const { table, asked } = printed();
  const ui = enhance(table, { spec });
  click($(ui.element, '[data-pg-key="next"]'));
  assert.equal(ui.element.querySelector('table')?.getAttribute('aria-busy'), 'true');
  await ui.table.settled();
  assert.deepEqual(asked, ['/api/invoices?page=3']);
  assert.deepEqual(rowsShown(ui.element), ['INV-5']);
  click($(ui.element, '[data-pg-key="prev"]'));
  await ui.table.settled();
  assert.deepEqual(asked, ['/api/invoices?page=3', '/api/invoices?page=2']);
});

test('sorting and searching ask the server with the whole query', async () => {
  const { table, asked } = printed({ n: 1 });
  const ui = enhance(table, { spec });
  click($(ui.element, 'th[data-pg-col="amount"] button'));
  await ui.table.settled();
  assert.deepEqual(asked, ['/api/invoices?sort=amount']);
  assert.deepEqual(rowsShown(ui.element), ['INV-1', 'INV-4']);
  ui.table.setSearch('cah');
  await ui.table.settled();
  assert.deepEqual(asked.slice(1), ['/api/invoices?q=cah&sort=amount']);
  assert.deepEqual(rowsShown(ui.element), ['INV-3']);
});

test('as cards, the printed first page asks for nothing and Show more asks for the next page only', async () => {
  const { table, asked } = printed({ n: 1, url: 'https://example.test/invoices' });
  const ui = enhance(table, { spec, layout: 'cards' });
  await wait();
  assert.deepEqual(asked, []);
  assert.deepEqual(texts(ui.element, 'article h3'), ['INV-1', 'INV-2']);
  click($(ui.element, '[data-pg-key="show-more"]'));
  await ui.table.settled();
  assert.deepEqual(asked, ['/api/invoices?page=2']);
  assert.deepEqual(texts(ui.element, 'article h3'), ['INV-1', 'INV-2', 'INV-3', 'INV-4']);
});

test('as cards over a later printed page, the pages before it are asked for so the cards start at the first row', async () => {
  const { table, asked } = printed({ n: 2 });
  const ui = enhance(table, { spec, layout: 'cards' });
  await ui.table.settled();
  assert.deepEqual(asked.slice(0, 1), ['/api/invoices']);
  assert.deepEqual(texts(ui.element, 'article h3'), ['INV-1', 'INV-2', 'INV-3', 'INV-4']);
});

test('without data-pg-total the printed page is asked for once', async () => {
  const { table, asked } = printed({ attrs: 'data-pg-src="/api/invoices?list=1"' });
  const ui = enhance(table, { spec });
  await ui.table.settled();
  assert.deepEqual(asked, ['/api/invoices?list=1&page=2']); // the query comes from the address
  assert.deepEqual(rowsShown(ui.element), ['INV-3', 'INV-4']);
});

test('options win over the attributes, and a load function replaces fetch', async () => {
  const { table, asked } = printed({ attrs: '' });
  const calls: string[] = [];
  const ui = enhance(table, { spec, server: { load: async (q) => (calls.push(q), answer(q)), total: 5, query: 'page=2' } });
  ui.table.goToPage(1);
  await ui.table.settled();
  assert.deepEqual([asked, calls], [[], ['']]);
});

test('a failed load offers Try again and a link to the same view as the printed page', async () => {
  const { table } = printed({ fail: true, url: 'https://example.test/invoices?tab=open&page=2' });
  const ui = enhance(table, { spec });
  ui.table.sortBy('client');
  await ui.table.settled();
  const box = $(ui.element, '.pg-error');
  assert.equal(box.hidden, false);
  const link = $(box, 'a[data-pg-key="plain-page"]') as HTMLAnchorElement;
  assert.equal(link.textContent, 'Open this view as a plain page');
  assert.equal(link.getAttribute('href'), '/invoices?tab=open&sort=client');
  assert.equal($(box, 'button').textContent, 'Try again');
});

test('on an address whose path starts with //, the plain page link stays on this site', async () => {
  const { table } = printed({ fail: true, url: 'https://example.test//evil.test/invoices?page=2' });
  const ui = enhance(table, { spec });
  ui.table.sortBy('client');
  await ui.table.settled();
  const href = $(ui.element, 'a[data-pg-key="plain-page"]').getAttribute('href')!;
  assert.equal(new URL(href, 'https://example.test//evil.test/invoices?page=2').href, 'https://example.test//evil.test/invoices?sort=client');
});

test('fallbackLink false leaves the link out; Indonesian words are used with messages id', async () => {
  const off = printed({ fail: true });
  const a = enhance(off.table, { spec, fallbackLink: false });
  a.table.goToPage(1);
  await a.table.settled();
  assert.equal(a.element.querySelector('[data-pg-key="plain-page"]'), null);
  const id = printed({ fail: true });
  const b = enhance(id.table, { spec, messages: 'id' });
  b.table.goToPage(1);
  await b.table.settled();
  assert.equal($(b.element, '[data-pg-key="plain-page"]').textContent, 'Buka tampilan ini sebagai halaman biasa');
});

test('with syncUrl, an address past the end is set to the printed last page, and nothing is asked', async () => {
  const { win, table, asked } = printed({ n: 3, url: 'https://example.test/invoices?page=9&tab=open', attrs: 'data-pg-src="/api/invoices" data-pg-total="5"' });
  const ui = enhance(table, { spec, syncUrl: true });
  await wait();
  assert.deepEqual(asked, []);
  assert.equal(win.location.search, '?tab=open&page=3');
  assert.equal($(ui.element, '[aria-current="page"]').textContent, '3');
  assert.deepEqual(rowsShown(ui.element), ['INV-5']);
});

test('when mounting fails the printed table stays on screen', () => {
  const { doc, table } = printed();
  const options = {
    spec,
    get pageSizes(): number[] {
      throw new Error('boom');
    },
  };
  assert.throws(() => enhance(table, options), /boom/);
  assert.equal(table.hidden, false);
  assert.equal(($(doc.body, 'nav[data-pg-for]') as HTMLElement).hidden, false);
  assert.equal(doc.querySelectorAll('.pg').length, 0);
});

test('destroy brings back the printed table and its parts', () => {
  const { doc, table } = printed();
  const ui = enhance(table, { spec });
  ui.destroy();
  assert.equal(table.hidden, false);
  assert.equal(($(doc.body, 'nav[data-pg-for]') as HTMLElement).hidden, false);
  assert.equal(($(doc.body, '#find') as HTMLElement).hidden, false);
  assert.equal(table.getAttribute('style'), null);
});

test('a page whose CSS shows its form with display: flex still gets it hidden, and its own inline display comes back', () => {
  const { doc, table } = printed();
  const nav = $(doc.body, 'nav[data-pg-for]');
  nav.style.display = 'flex';
  const ui = enhance(table, { spec });
  assert.equal(nav.style.getPropertyValue('display'), 'none');
  assert.equal(nav.style.getPropertyPriority('display'), 'important');
  ui.destroy();
  assert.equal(nav.style.display, 'flex');
});

test('server paging with no address to ask is a programming mistake and throws', () => {
  const { table } = printed({ attrs: 'data-pg-src=""' });
  assert.throws(() => enhance(table, { spec }), /server paging needs/);
});
