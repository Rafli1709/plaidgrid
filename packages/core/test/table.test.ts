// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTable, defineTable, localRows, readQuery, writeQuery } from '../src/index.ts';
import type { View } from '../src/index.ts';
import { numberText } from '../src/values.ts';

const specDir = join(import.meta.dirname, '..', '..', '..', 'spec');
const spec = defineTable(JSON.parse(readFileSync(join(specDir, 'tables', 'people.table.json'), 'utf8')));
const rows: Record<string, unknown>[] = JSON.parse(readFileSync(join(specDir, 'data', 'people.json'), 'utf8'));
const make = (query = '', extra: Record<string, unknown> = {}) => createTable({ spec, source: localRows(rows), locale: 'en', query, ...extra });

test('sortBy: ascending, descending, then back to the default', () => {
  const t = make();
  t.sortBy('age');
  assert.equal(t.toQuery(), 'sort=age');
  t.sortBy('age');
  assert.equal(t.toQuery(), 'sort=-age');
  t.sortBy('age');
  assert.equal(t.toQuery(), '');
  // the default column starts at ascending too, so it never seems stuck
  t.sortBy('joined');
  assert.equal(t.toQuery(), 'sort=joined');
  t.sortBy('joined');
  assert.equal(t.toQuery(), '');
});

test('sortBy with add keeps earlier columns, up to three, and starts from the default sort', () => {
  const t = make();
  t.sortBy('team', { add: true });
  assert.equal(t.toQuery(), 'sort=-joined,team');
  t.sortBy('age', { add: true });
  assert.equal(t.toQuery(), 'sort=-joined,team,age');
  t.sortBy('score', { add: true }); // a fourth is refused
  assert.equal(t.toQuery(), 'sort=-joined,team,age');
  t.sortBy('team', { add: true });
  assert.equal(t.toQuery(), 'sort=-joined,-team,age');
  t.sortBy('team', { add: true });
  assert.equal(t.toQuery(), 'sort=-joined,age');
  const h = t.view().headers.find((x) => x.id === 'age')!;
  assert.deepEqual([h.sort, h.sortIndex], ['asc', 2]);
});

test('sortBy refuses a column that is not sortable or does not exist', () => {
  const t = make();
  assert.throws(() => t.sortBy('note'));
  assert.throws(() => t.sortBy('nope'));
});

test('a change of search, filter or sort goes back to page 1; paging and layout do not', () => {
  const t = make('sort=id&page=3');
  t.setFilter('team', 'dev');
  assert.equal(t.view().page, 1);
  t.goToPage(2);
  t.setSearch('a');
  assert.equal(t.view().page, 1);
  t.goToPage(2);
  t.sortBy('age');
  assert.equal(t.view().page, 1);
  t.goToPage(2);
  t.setColumnHidden('email', true);
  assert.equal(t.view().page, 2);
});

test('setters report a wrong value instead of throwing, and a good value clears the report', () => {
  const t = make();
  t.setFilter('team', 'marketing');
  assert.deepEqual(t.view().problems.map((p) => [p.param, p.code]), [['team', 'not_allowed']]);
  assert.equal(t.view().filters.team, undefined);
  t.setFilter('team', 'dev');
  assert.deepEqual(t.view().problems, []);
  t.goToPage(0);
  t.setPageSize(1000);
  assert.deepEqual(t.view().problems.map((p) => p.code), ['bad_page', 'per_page_capped']);
  assert.equal(t.view().perPage, 25);
  t.setSearch('x'.repeat(101));
  assert.equal(t.view().problems.at(-1)?.code, 'too_long');
  assert.throws(() => t.setFilter('nope', 'x'));
});

test('setFilter takes lists, numbers and booleans; a list item with a comma is kept whole', () => {
  const t = make('sort=id');
  t.setFilter('city', ['Washington, D.C.']);
  assert.deepEqual(t.view().rows.map((r) => r.id), ['20']);
  assert.equal(t.toQuery(), 'city=Washington%2C%20D.C.&city=&sort=id');
  t.setFilter('city', ['Solo', 'Washington, D.C.']);
  assert.deepEqual(t.view().rows.map((r) => r.id), ['14', '20', '38']);
  t.clearFilter('city');
  t.setFilter('age', 29);
  t.setFilter('remote', false);
  assert.deepEqual(t.view().rows.map((r) => r.id), ['4', '34'].filter((id) => rows.find((r) => String(r.id) === id)!.remote === false));
  t.clearFilters();
  assert.equal(t.toQuery(), 'sort=id');
});

test('getState and setState carry the query, the paging mode and the layout', () => {
  const t = make('q=a&status=active,away&sort=-age&page=2&per_page=5');
  t.setColumnHidden('email', true);
  t.moveColumn('note', 1);
  t.setColumnWidth('name', 180);
  t.setPagingMode('more');
  const saved = JSON.parse(JSON.stringify(t.getState()));
  const u = make();
  u.setState(saved);
  assert.equal(u.toQuery(), t.toQuery());
  assert.deepEqual(u.getState(), t.getState());
  assert.deepEqual(u.view().headers.slice(0, 3).map((h) => h.id), ['id', 'note', 'name']);
  assert.ok(!u.view().headers.some((h) => h.id === 'email'));
  assert.equal(u.view().headers.find((h) => h.id === 'name')!.width, 180);
});

test('setState checks a saved state like a query: wrong parts are reported, unknown columns dropped', () => {
  const t = make();
  t.setState({ v: 1, search: '', filters: { team: 'marketing', min_age: 'x' }, sort: 'nope', page: -1, perPage: 5, paging: 'pages', columns: { order: ['zzz', 'name'], hidden: ['zzz'], widths: { zzz: 5, name: -1 } } });
  assert.deepEqual(t.view().problems.map((p) => p.param), ['team', 'min_age', 'sort', 'page']);
  assert.equal(t.view().headers[0].id, 'name');
  assert.equal(t.view().headers[0].width, null);
});

test("'more' paging keeps earlier pages; loadMore stops at the last page", () => {
  const t = make('sort=id&per_page=15', { paging: 'more' });
  let v = t.view();
  assert.deepEqual([v.rows.length, v.from, v.to, v.pages], [15, 1, 15, 3]);
  assert.equal(t.loadMore(), true);
  v = t.view();
  assert.deepEqual([v.rows.length, v.from, v.to, v.page], [30, 1, 30, 2]);
  assert.equal(t.loadMore(), true);
  assert.equal(t.loadMore(), false);
  assert.equal(t.view().rows.length, 40);
  t.setPagingMode('pages');
  v = t.view();
  assert.deepEqual([v.rows.length, v.from, v.to, v.page], [10, 31, 40, 3]);
  assert.equal(t.loadMore(), false);
});

test('cells are formatted with the locale; headers follow the layout', () => {
  const t = make('ids=5,20&sort=id', { locale: 'en-US' });
  const [elodie, oscar] = t.view().rows;
  const cell = (r: typeof elodie, id: string) => r.cells.find((c) => c.id === id)!.text;
  assert.equal(cell(elodie, 'joined'), 'Feb 29, 2028');
  assert.equal(cell(elodie, 'score'), '123,456,789,012,345,678.12');
  assert.equal(cell(oscar, 'score'), '-1,000,000,000,000,000,000.00');
  assert.equal(cell(elodie, 'age'), '35');
  assert.equal(cell(elodie, 'remote'), 'false');
  assert.equal(cell(elodie, 'name'), 'Élodie Martin');
  const ann = make('ids=1', { locale: 'id-ID' }).view().rows[0];
  assert.equal(cell(ann, 'score'), '1.250.000,00');
  assert.equal(cell(ann, 'joined'), '15 Jan 2026');
});

test('a getter in read replaces row[column.id]', () => {
  const data = [{ id: 1, total: { amount: '5' } }, { id: 2, total: { amount: '-1' } }];
  const s = defineTable({ v: 1, rowId: 'id', columns: [{ id: 'id', title: 'ID', kind: 'int' }, { id: 'amount', title: 'Amount', kind: 'decimal', sortable: true }], sort: { default: 'amount' } });
  const t = createTable({ spec: s, source: localRows(data), read: { amount: (r: (typeof data)[number]) => r.total.amount } });
  assert.deepEqual(t.view().rows.map((r) => r.id), ['2', '1']);
});

test('more rows than memoryLimit still work and are reported as too_many_rows', () => {
  const t = make('', { memoryLimit: 39 });
  assert.equal(t.view().total, 40);
  assert.deepEqual(t.view().problems.map((p) => p.code), ['too_many_rows']);
  assert.deepEqual(make('', { memoryLimit: 40 }).view().problems, []);
});

test('subscribe is called with the new view after every change, until unsubscribed or destroyed', () => {
  const t = make();
  const seen: View<unknown>[] = [];
  const stop = t.subscribe((v) => seen.push(v));
  t.setSearch('ann');
  t.select(['1']);
  assert.equal(seen.length, 2);
  assert.equal(seen[1].selection.count, 1);
  stop();
  t.setSearch('');
  assert.equal(seen.length, 2);
  t.subscribe((v) => seen.push(v));
  t.destroy();
  t.setSearch('x');
  assert.equal(seen.length, 2);
});

test('getSelection gives what a server action needs', () => {
  const t = make('team=dev&page=2');
  t.selectAllMatching();
  t.unselect([3]);
  assert.deepEqual(t.getSelection(), { allMatching: true, ids: [], except: ['3'], query: 'team=dev' });
  assert.equal(t.isSelected(3), false);
  assert.equal(t.isSelected('4'), true);
});

test('CSV: a value that is not of its column\'s kind is guarded like text; real numbers are not', async () => {
  const odd = defineTable({ v: 1, rowId: 'id', columns: [
    { id: 'id', title: 'ID', kind: 'int' }, { id: 'a', title: 'A', kind: 'decimal', format: 'percent' }, { id: 'd', title: 'D', kind: 'date' }, { id: 'b', title: 'B', kind: 'bool' },
  ] });
  const data = [{ id: 1, a: '=1+1', d: '@SUM(1)', b: '+1+1' }, { id: 2, a: '-0.5', d: '2026-01-02', b: true }, { id: 3, a: -2, d: '-', b: null }];
  const t = createTable<Record<string, unknown>>({ spec: odd, source: localRows(data), locale: 'en' });
  assert.equal(await t.exportCsv({ rows: 'matching' }), "ID,A,D,B\r\n1,'=1+1,'@SUM(1),'+1+1\r\n2,-0.5,2026-01-02,true\r\n3,-2,'-,\r\n");
  const shown = (await t.exportCsv({ rows: 'matching', formatted: true })).split('\r\n');
  assert.equal(shown[1], "1,'=1+1,'@SUM(1),'+1+1");
  assert.match(shown[2], /^2,-50%,/);
});

test('a NUL in a query given as an object or as URLSearchParams is a bad value, as in a query text', () => {
  for (const input of [{ q: 'a\u0000b' }, new URLSearchParams('q=a%00b'), 'q=a%00b']) {
    const r = readQuery(spec, input);
    assert.equal(r.state.search, '');
    assert.deepEqual(r.problems.map((p) => [p.param, p.code]), [['q', 'bad_value']]);
  }
});

test('CSV: formatted text when asked, with the formula guard still on text columns', async () => {
  const t = make('ids=8,20&sort=id', { locale: 'en-US' });
  const csv = await t.exportCsv({ rows: 'matching', formatted: true });
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 4);
  assert.ok(lines[1].includes(",'=SUM(A1:A9)"), lines[1]);
  assert.ok(lines[2].includes('"-1,000,000,000,000,000,000.00"'), lines[2]);
});

test('readQuery accepts URLSearchParams and plain objects like $_GET', () => {
  const fromText = readQuery(spec, '?status=away,new&ids=3&ids=7&q=ann');
  const fromParams = readQuery(spec, new URLSearchParams('status=away,new&ids=3&ids=7&q=ann'));
  const fromObject = readQuery(spec, { status: 'away,new', ids: [3, '7'], q: 'ann', other: { x: 1 } });
  assert.deepEqual(fromParams, fromText);
  assert.deepEqual(fromObject, fromText);
  const broken = readQuery(spec, { q: '\ud800', team: { a: 1 } });
  assert.deepEqual(broken.problems.map((p) => [p.param, p.code]), [['q', 'bad_value'], ['team', 'bad_value']]);
  assert.equal(writeQuery(spec, fromText.state), 'q=ann&status=away,new&ids=3,7');
});

test('a table can start from a query and turns the page past the end into the last page', () => {
  const t = make('team=ops&page=7');
  assert.equal(t.view().page, 1);
  assert.equal(t.toQuery(), 'team=ops');
});

test('a stored number with very many zeros does not slow the table down', () => {
  const zeros = '0'.repeat(100_000);
  const started = performance.now();
  assert.equal(numberText('1.' + zeros + '1'), '1.' + zeros + '1');
  assert.equal(numberText('1.5' + zeros), '1.5');
  assert.equal(numberText('-0.' + zeros), '0');
  assert.ok(performance.now() - started < 1000, 'took ' + Math.round(performance.now() - started) + ' ms');
});

test('sortBy allowed: the order of the list, then other values by their letters, then empty ones, in both directions', () => {
  const level = { v: 1, rowId: 'id', columns: [{ id: 'id', title: 'ID', kind: 'int' }, { id: 'level', title: 'Level', kind: 'text', allowed: ['low', 'medium', 'high'], sortable: true, sortBy: 'allowed' }] };
  const values = ['high', null, 'zzz', 'low', 'aaa', 'medium', '', 'low'];
  const t = createTable({ spec: defineTable(level), source: localRows(values.map((v, i) => ({ id: i + 1, level: v }))), locale: 'en', query: 'sort=level' });
  const shown = () => t.view().rows.map((r) => r.id);
  assert.deepEqual(shown(), ['4', '8', '6', '1', '5', '3', '2', '7']);
  t.sortBy('level');
  assert.deepEqual(shown(), ['1', '6', '4', '8', '3', '5', '2', '7']);
});
