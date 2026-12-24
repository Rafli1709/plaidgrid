// SPDX-License-Identifier: MIT
// <PlaidTable> and usePlaidTable(): drawn once, kept across renders, new rows and options in place, rows from a server.

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { $, React, act, button, click, complaints, h, names, page, people, settle, spec, type } from './helpers.ts';
import type { Row } from './helpers.ts';
import type { ServerResponse, Table } from '@plaidgrid/core';
import type { Mounted, PlaidTableProps } from '@plaidgrid/react';

const { PlaidTable, usePlaidTable } = await import('@plaidgrid/react');

afterEach(() => {
  assert.deepEqual(complaints.splice(0), [], 'React has nothing to say');
});

const table = (props: Partial<PlaidTableProps<Row>> = {}) => h(PlaidTable<Row>, { spec, rows: people, caption: 'People', ...props } as PlaidTableProps<Row>);

test('draws the table once, also in StrictMode, and takes it away again', async () => {
  const p = page();
  await p.draw(h(React.StrictMode, null, table({ className: 'mine', id: 'people' })));
  assert.equal(p.host.querySelectorAll('table').length, 1);
  assert.deepEqual(names(p.host), ['Ana', 'Budi']);
  assert.equal($(p.host, '#people').className, 'mine');
  assert.ok($(p.host, '#people > .pg'));
  await click($(p.host, 'th[data-pg-col="name"] button'));
  await click($(p.host, 'th[data-pg-col="name"] button'));
  assert.deepEqual(names(p.host), ['Eko', 'Dewi']);
  await p.close();
  assert.equal(document.body.querySelector('table'), null);
});

test('React content in cells follows the newest render, and leaves with its row', async () => {
  const p = page();
  const gone: string[] = [];
  function Team({ word, row }: { word: string; row: Row }) {
    React.useEffect(() => () => void gone.push(row.name), []);
    return h('b', null, word + ' ' + row.team);
  }
  const draw = (word: string) => p.draw(table({ render: { team: (_cell, row) => h(Team, { word, row }) } }));
  const words = () => Array.from(p.host.querySelectorAll('tbody b')).map((e) => e.textContent);
  await draw('team');
  assert.deepEqual(words(), ['team red', 'team blue']);
  const row = $(p.host, 'tbody tr');
  await draw('side');
  assert.deepEqual(words(), ['side red', 'side blue']);
  assert.equal($(p.host, 'tbody tr'), row, 'the table itself is not drawn again');
  assert.deepEqual(gone, []);
  await click(button(p.host, 'Next page'));
  assert.deepEqual(words(), ['side red', 'side blue']);
  assert.deepEqual(gone, ['Ana', 'Budi']);
  await p.close();
});

test('new rows show at once, with the search, sort, page and selection kept', async () => {
  const p = page();
  await p.draw(table());
  await click($(p.host, 'th[data-pg-col="team"] button'));
  await click(button(p.host, 'Next page'));
  await click($(p.host, 'tbody input[type="checkbox"]'));
  const before = names(p.host);
  const picked = before[0];
  await p.draw(table({ rows: people.map((r) => ({ ...r, name: r.name + '!' })) }));
  assert.deepEqual(names(p.host), before.map((n) => n + '!'));
  assert.equal($(p.host, 'tbody input[type="checkbox"]').checked, true, picked + ' is still picked');
  await p.draw(table({ rows: people.slice(0, 1) }));
  assert.deepEqual(names(p.host), ['Ana'], 'a page that is gone becomes the last one');
  await p.close();
});

test('rows made anew on every render do not go round in a circle', async () => {
  const p = page();
  let renders = 0;
  function Reds() {
    renders++;
    const { table: t, view } = usePlaidTable<Row>({ spec, rows: people.filter((r) => r.team === 'red') });
    return h('div', null, h('output', null, String(view.total)), h(PlaidTable<Row>, { table: t, caption: 'Reds' }));
  }
  await p.draw(h(Reds));
  assert.equal($(p.host, 'output').textContent, '3');
  assert.ok(renders < 5, String(renders));
  await p.close();
});

test('a new caption is written in place; a new setting draws the table again with its state and focus', async () => {
  const p = page();
  const ref = React.createRef<Mounted<Row>>();
  await p.draw(table({ ref } as object));
  const search = $(p.host, 'input[type="search"]');
  await act(async () => search.focus());
  await p.draw(table({ caption: 'People (5)', ref } as object));
  assert.equal($(p.host, 'caption').textContent, 'People (5)');
  assert.equal(document.activeElement, search);
  await click($(p.host, 'th[data-pg-col="name"] button'));
  await click($(p.host, 'th[data-pg-col="name"] button'));
  await click($(p.host, 'tbody input[type="checkbox"]'));
  await act(async () => search.focus());
  await p.draw(table({ messages: 'id', locale: 'id-ID', ref } as object));
  assert.deepEqual(names(p.host), ['Eko', 'Dewi']);
  assert.equal($(p.host, 'tbody input[type="checkbox"]').checked, true, 'the selection comes along to the new locale');
  const again = $(p.host, 'input[type="search"]');
  assert.notEqual(again, search);
  assert.equal(document.activeElement, again);
  assert.equal($(p.host, 'label').textContent, 'Cari');
  assert.equal(p.host.querySelectorAll('table').length, 1);
  assert.equal(ref.current!.layout(), 'table');
  await p.close();
});

test('the newest onRowActivate runs', async () => {
  const p = page();
  const opened: string[] = [];
  const draw = (word: string) => p.draw(table({ onRowActivate: (row) => void opened.push(word + ' ' + row.row.name) }));
  await draw('first');
  await draw('second');
  await click($(p.host, 'tbody .pg-open'));
  assert.deepEqual(opened, ['second Ana']);
  await p.close();
});

/** Answers with one page, and counts. */
function server() {
  const asked: { query: string; signal: AbortSignal }[] = [];
  return {
    asked,
    async load(query: string, signal?: AbortSignal): Promise<ServerResponse<Row>> {
      asked.push({ query, signal: signal! });
      const n = Number(new URLSearchParams(query).get('page') ?? 1);
      await new Promise((r) => setTimeout(r, 1));
      return { rows: people.slice((n - 1) * 2, n * 2), total: people.length, page: n, perPage: 2 };
    },
  };
}

test('rows from a server: one question per page, also in StrictMode', async () => {
  const p = page();
  const s = server();
  const el = () => h(React.StrictMode, null, h(PlaidTable<Row>, { spec, load: (q, signal) => s.load(q, signal), caption: 'People' }));
  await p.draw(el());
  await settle();
  assert.equal(s.asked.length, 1);
  assert.deepEqual(names(p.host), ['Ana', 'Budi']);
  await p.draw(el());
  await settle();
  assert.equal(s.asked.length, 1, 'a new function for the same rows asks nothing');
  await click(button(p.host, 'Next page'));
  await settle();
  assert.deepEqual(s.asked.map((a) => a.query), ['', 'page=2']);
  assert.deepEqual(names(p.host), ['Citra', 'Dewi']);
  await click(button(p.host, 'Next page'));
  await p.close();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(s.asked.length, 3);
  await new Promise((r) => setTimeout(r, 5));
});

test('a component that leaves stops its question', async () => {
  const p = page();
  let signal: AbortSignal | undefined;
  await p.draw(h(PlaidTable<Row>, { spec, load: (_q, s) => { signal = s; return new Promise(() => undefined); }, caption: 'People' }));
  assert.equal(signal!.aborted, false);
  await p.close();
  await new Promise((r) => setTimeout(r, 2));
  assert.equal(signal!.aborted, true);
});

test('an answer that came with the page is shown without asking', async () => {
  const p = page();
  const s = server();
  await p.draw(h(PlaidTable<Row>, { spec, load: s.load, answer: { rows: people.slice(0, 2), total: 5, page: 1, perPage: 2 }, caption: 'People' }));
  await settle();
  assert.deepEqual(names(p.host), ['Ana', 'Budi']);
  assert.equal(s.asked.length, 0);
  await p.close();
});

test('a table hidden by <Activity> and shown again keeps its state, and asks again for what was cut off', async (t) => {
  const Activity = (React as unknown as { Activity?: Parameters<typeof h>[0] }).Activity;
  if (!Activity) return t.skip('this React has no <Activity>');
  const p = page();
  const s = server();
  let held = true;
  const draw = (mode: string) => p.draw(h(Activity, { mode } as object, h(PlaidTable<Row>, { spec, load: async (q, signal) => {
    if (held) await new Promise((_r, no) => signal!.addEventListener('abort', () => no(signal!.reason)));
    return s.load(q, signal);
  }, caption: 'People' })));
  await draw('visible');
  await draw('hidden');
  await settle();
  held = false;
  await draw('visible');
  await settle();
  assert.deepEqual(names(p.host), ['Ana', 'Budi']);
  await click(button(p.host, 'Next page'));
  await settle();
  await draw('hidden');
  await draw('visible');
  assert.deepEqual(names(p.host), ['Citra', 'Dewi']);
  await p.close();
});

test('markup of your own: the hook gives the view and the table', async () => {
  const p = page();
  let t: Table<Row>;
  function Mine() {
    const { table: own, view } = usePlaidTable<Row>({ spec, rows: people, read: { name: (r) => r.name.toUpperCase() } });
    t = own;
    return h('div', null,
      h('input', { value: view.search, onChange: (e: { target: HTMLInputElement }) => own.setSearch(e.target.value) }),
      h('ul', null, view.rows.map((r) => h('li', { key: r.id }, r.cells[0].text))));
  }
  await p.draw(h(Mine));
  const items = () => Array.from(p.host.querySelectorAll('li')).map((e) => e.textContent);
  assert.deepEqual(items(), ['ANA', 'BUDI']);
  await type($(p.host, 'input'), 'dew');
  assert.deepEqual(items(), ['DEWI']);
  assert.equal($(p.host, 'input').value, 'dew');
  await act(async () => t!.setSearch(''));
  assert.deepEqual(items(), ['ANA', 'BUDI']);
  await p.close();
});
