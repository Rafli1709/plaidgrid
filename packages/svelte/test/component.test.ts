// SPDX-License-Identifier: MIT
// <PlaidTable>, use:plaidTable and createPlaidTable in Svelte: snippets in the cells, reactive rows, editing and unmounting.

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { $, complaints, names, people, settle, spec, win } from './helpers.ts';
import type { Row } from './helpers.ts';

const { mount, unmount, flushSync } = await import('svelte');
const { createPlaidTable, plaidTable } = await import('@plaidgrid/svelte');
const Harness = (await import('./Harness.svelte' as string)).default;

afterEach(() => {
  assert.deepEqual(complaints.splice(0), [], 'Svelte has nothing to say');
});

function page(props: Record<string, unknown>) {
  const host = win.document.createElement('div');
  win.document.body.append(host);
  const app = mount(Harness, { target: host, props }) as unknown as { set(next: object): void; setMark(m: string): void; rows(): Row[] };
  flushSync();
  return {
    host,
    app,
    async close() {
      await unmount(app as never);
      host.remove();
    },
  };
}
const click = async (el: Element) => {
  (el as HTMLElement).click();
  await settle();
};

test('draws the table; cell snippets follow their state; unmounting leaves nothing', async () => {
  const p = page({ start: { spec, rows: people(), caption: 'People', class: 'mine' } });
  await settle();
  assert.equal($(p.host, 'caption').textContent, 'People');
  assert.ok(p.host.querySelector('div.mine .pg-table'));
  assert.deepEqual(names(p.host), ['Ana!', 'Budi!', 'Citra!']);
  p.app.setMark('?');
  await settle();
  assert.deepEqual(names(p.host), ['Ana?', 'Budi?', 'Citra?']);
  await click($(p.host, '[data-pg-key="page-2"]'));
  assert.deepEqual(names(p.host), ['Dewi?']);
  await p.close();
  assert.equal(win.document.querySelector('table'), null);
});

test('reactive rows: a new array or a changed value shows, with the page and sort kept', async () => {
  const p = page({ start: { spec, rows: people(), caption: 'People' }, snippets: false });
  await settle();
  await click($(p.host, 'th[data-pg-col="name"] button'));
  p.app.set({ rows: [...people(), { id: 5, name: 'Bea', team: 'red' }] });
  await settle();
  assert.deepEqual(names(p.host), ['Ana', 'Bea', 'Budi']);
  assert.equal($(p.host, 'th[data-pg-col="name"]').getAttribute('aria-sort'), 'ascending');
  await p.close();
});

test('editing with onedit and save; settings draw the table again with its state', async () => {
  const events: string[] = [];
  const p = page({ start: { spec, rows: people(), caption: 'People', save: () => void events.push('save'), onedit: (c: { id: string }) => events.push('edit ' + c.id) }, snippets: false });
  await settle();
  await click($(p.host, '[data-pg-key="edit:name:1"]'));
  const input = $(p.host, '[data-pg-key="editor-input"]');
  input.value = 'Anna';
  input.closest('form')!.dispatchEvent(new win.Event('submit', { cancelable: true }));
  await settle();
  assert.deepEqual(events, ['save', 'edit 1']);
  assert.equal(names(p.host)[0], 'Anna');
  await click($(p.host, 'th[data-pg-col="name"] button'));
  p.app.set({ messages: 'id' });
  await settle();
  assert.equal($(p.host, 'label[for]').textContent, 'Cari');
  assert.equal($(p.host, 'th[data-pg-col="name"]').getAttribute('aria-sort'), 'ascending');
  await p.close();
});

test('use:plaidTable draws, takes new rows and settings, and goes away', async () => {
  const node = win.document.createElement('div');
  win.document.body.append(node);
  const rows = people();
  const action = plaidTable<Row>(node as unknown as HTMLElement, { spec, rows, caption: 'People' });
  assert.deepEqual(names(node), ['Ana', 'Budi', 'Citra']);
  action.update({ spec, rows: rows.slice(1), caption: 'People' });
  assert.deepEqual(names(node), ['Budi', 'Citra', 'Dewi']);
  action.update({ spec, rows: rows.slice(1), caption: 'Team' });
  assert.equal($(node, 'caption').textContent, 'Team');
  action.destroy();
  assert.equal(node.childNodes.length, 0);
  node.remove();
});

test('createPlaidTable is a store of the view', () => {
  const store = createPlaidTable<Row>({ spec, rows: people() });
  const seen: number[] = [];
  const stop = store.subscribe((view) => seen.push(view.total));
  store.table.setSearch('a');
  store.setRows([...people(), { id: 5, name: 'Ari', team: 'red' }]);
  assert.deepEqual(seen, [4, 2, 3]);
  stop();
  store.destroy();
});
