// SPDX-License-Identifier: MIT
// <plaid-grid> in happy-dom: JSON children and properties, attributes, events, new rows, and taking it down.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { definePlaidGrid } from '@plaidgrid/dom/element';
import type { PlaidGridElement } from '@plaidgrid/dom/element';
import { $, click, page, texts } from './helpers.ts';

const definition = {
  v: 1,
  rowId: 'id',
  columns: [
    { id: 'id', title: 'ID', kind: 'int', sortable: true },
    { id: 'name', title: 'Name', kind: 'text', priority: 1, sortable: true, searchable: true, editable: true },
    { id: 'team', title: 'Team', kind: 'text' },
  ],
};
const rows = [
  { id: 1, name: 'Ann', team: 'dev' },
  { id: 2, name: 'Budi', team: 'ops' },
];
const drawn = () => new Promise<void>((done) => setTimeout(done, 0));
const written = (name: string, data: unknown) => '<script type="application/json" data-pg="' + name + '">' + JSON.stringify(data) + '</script>';
const names = (el: Element) => texts(el, 'tbody tr[data-pg-id] th');

function setup(html: string) {
  const p = page();
  assert.ok(definePlaidGrid(p.win as unknown as Window));
  p.host.innerHTML = html;
  return { ...p, el: p.host.firstElementChild as PlaidGridElement };
}

test('draws from the JSON written inside it, with its settings from attributes', async () => {
  const { el } = setup('<plaid-grid caption="People" selectable="false" page-sizes="1,2">' + written('definition', definition) + written('rows', rows) + '</plaid-grid>');
  await drawn();
  assert.equal($(el, 'caption').textContent, 'People');
  assert.deepEqual(names(el), ['Ann', 'Budi']);
  assert.equal(el.querySelector('input[type="checkbox"][data-pg-key="select-1"]'), null);
  assert.equal(el.querySelector('script'), null, 'the JSON is read and cleared');
  assert.deepEqual(texts(el, '.pg-size option'), ['1', '2', '20']); // the definition's own size is always offered
  assert.ok(el.table);
  assert.ok(el.classList.contains('pg'));
});

test('the filter form is set with attributes', async () => {
  const filtered = { ...definition, columns: definition.columns.map((c) => (c.id === 'team' ? { ...c, allowed: ['dev', 'ops'] } : c)), filters: [{ name: 'team', column: 'team', op: 'in' }] };
  const { el } = setup('<plaid-grid caption="People" filter-live filter-select-all filter-layout="horizontal">' + written('definition', filtered) + written('rows', rows) + '</plaid-grid>');
  await drawn();
  assert.ok($(el, '.pg-filter-form').classList.contains('pg-horizontal'));
  assert.equal(el.querySelector('.pg-filter-form [type="submit"]'), null);
  assert.deepEqual(texts(el, 'fieldset label'), ['Select all', 'dev', 'ops']);
  el.setAttribute('filters', 'false');
  await drawn();
  assert.equal(el.querySelector('.pg-filter-form'), null);
});

test('events: ready, a changed query, a selection, a stored edit; new rows keep the sort', async () => {
  const { el, win } = setup('<plaid-grid caption="People" open-rows></plaid-grid>');
  const seen: [string, unknown][] = [];
  for (const name of ['ready', 'change', 'selection', 'edit', 'activate']) el.addEventListener('plaidgrid:' + name, (e) => seen.push([name, (e as CustomEvent).detail]));
  el.definition = definition as PlaidGridElement['definition'];
  el.rows = rows.map((r) => ({ ...r }));
  const saved: unknown[] = [];
  el.save = (c) => void saved.push(c.changes);
  await drawn();
  assert.deepEqual(seen.map((s) => s[0]), ['ready']);
  click($(el, 'th[data-pg-col="name"] button'));
  click($(el, 'th[data-pg-col="name"] button'));
  assert.deepEqual(names(el), ['Budi', 'Ann']);
  assert.equal((seen.at(-1)![1] as { query: string }).query, 'sort=-name');
  assert.ok(!seen.some((s) => s[0] === 'selection'), 'sorting picks nothing, so no selection event');
  click($(el, '[data-pg-key="select-2"]'));
  assert.equal((seen.at(-1)![1] as { ids: string[] }).ids[0], '2');
  click($(el, 'tr[data-pg-id="1"] .pg-open'));
  assert.equal(seen.at(-1)![0], 'activate');

  click($(el, '[data-pg-key="edit:name:1"]'));
  const input = $(el, '[data-pg-key="editor-input"]') as HTMLInputElement;
  input.value = 'Anna';
  input.closest('form')!.dispatchEvent(new (win as unknown as { Event: typeof Event }).Event('submit', { cancelable: true }));
  await drawn();
  assert.deepEqual(saved, [{ name: 'Anna' }]);
  assert.equal(seen.at(-1)![0], 'edit');

  el.rows = [{ id: 3, name: 'Cici', team: 'dev' }, { id: 4, name: 'Dedi', team: 'ops' }];
  assert.deepEqual(names(el), ['Dedi', 'Cici'], 'still sorted by name, descending');
});

test('server rows from src; a changed attribute draws again and keeps the view; taking it out stops it', async () => {
  const p = page();
  definePlaidGrid(p.win as unknown as Window);
  const asked: string[] = [];
  (p.win as unknown as { fetch: unknown }).fetch = async (url: string) => {
    asked.push(url);
    return { ok: true, status: 200, json: async () => ({ rows: rows, total: 2, page: 1, perPage: 20 }) };
  };
  p.host.innerHTML = '<plaid-grid caption="People" src="/people.json">' + written('definition', definition) + '</plaid-grid>';
  const el = p.host.firstElementChild as PlaidGridElement;
  await drawn();
  await drawn();
  assert.deepEqual(names(el), ['Ann', 'Budi']);
  assert.deepEqual(asked, ['/people.json']);
  el.table!.sortBy('name');
  await drawn();
  el.setAttribute('messages', 'id');
  await drawn();
  await drawn();
  assert.equal($(el, 'label[for]').textContent, 'Cari');
  assert.equal(el.table!.toQuery(), 'sort=name');
  const table = el.table!;
  let notified = 0;
  table.subscribe(() => notified++);
  el.remove();
  await drawn();
  assert.equal(el.table, null);
  assert.equal(el.childNodes.length, 0);
});

test('waits for a definition; importing on a server does nothing', async () => {
  const { el } = setup('<plaid-grid caption="Empty"></plaid-grid>');
  await drawn();
  assert.equal(el.querySelector('table'), null);
  el.definition = definition as PlaidGridElement['definition'];
  await drawn();
  assert.equal(el.querySelectorAll('tbody tr[data-pg-id]').length, 0);
  assert.equal($(el, '.pg-empty td').textContent, 'No matching rows');
  assert.equal(definePlaidGrid(undefined), undefined, 'no window, nothing to define');
});
