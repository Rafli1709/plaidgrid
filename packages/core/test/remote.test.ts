// SPDX-License-Identifier: MIT
// Server data through remoteRows: a stand-in server answers from the same 40 rows, by the same core rules.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTable, defineTable, localRows, readQuery, remoteRows } from '../src/index.ts';
import type { ServerResponse } from '../src/index.ts';

const specDir = join(import.meta.dirname, '..', '..', '..', 'spec');
const spec = defineTable(JSON.parse(readFileSync(join(specDir, 'tables', 'people.table.json'), 'utf8')));
const rows: Record<string, unknown>[] = JSON.parse(readFileSync(join(specDir, 'data', 'people.json'), 'utf8'));
type Row = Record<string, unknown>;

/** Answers like a v1 server: reads the query, filters, sorts, pages, and moves nothing past the end (the client does). */
function answer(query: string): ServerResponse<Row> {
  const local = createTable({ spec, source: localRows(rows), locale: 'en', query });
  const read = readQuery(spec, query);
  const v = local.view();
  const askedPage = read.state.page;
  const shown = askedPage > v.pages ? [] : v.rows.map((r) => r.row);
  return { v: 1, rows: shown, total: v.total, page: askedPage, perPage: v.perPage, ignored: read.problems };
}

function server(options: { delay?: (query: string) => number } = {}) {
  const calls: string[] = [];
  const signals: (AbortSignal | undefined)[] = [];
  const load = (query: string, signal: AbortSignal | undefined) => {
    calls.push(query);
    signals.push(signal);
    const ms = options.delay ? options.delay(query) : 0;
    return new Promise<ServerResponse<Row>>((resolve) => setTimeout(() => resolve(answer(query)), ms));
  };
  return { calls, signals, source: remoteRows<Row>({ load }) };
}

test('loads the first page at once and shows loading until it comes', async () => {
  const s = server();
  const t = createTable({ spec, source: s.source, query: 'sort=id' });
  assert.equal(t.view().status, 'loading');
  const v = await t.settled();
  assert.equal(v.status, 'ready');
  assert.deepEqual(v.rows.map((r) => r.id), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assert.deepEqual([v.total, v.pages, v.from, v.to], [40, 4, 1, 10]);
  assert.deepEqual(s.calls, ['sort=id']);
});

test('late answers are dropped and the older request is aborted, so fast typing never shows old rows', async () => {
  const s = server({ delay: (q) => (q.includes('q=a&') || q === 'q=a' ? 50 : 5) });
  const t = createTable({ spec, source: s.source });
  t.setSearch('a');
  t.setSearch('ann');
  const v = await t.settled();
  assert.deepEqual(v.rows.map((r) => r.id), ['1']);
  assert.equal(s.signals[1]?.aborted, true);
  assert.equal(s.signals[2]?.aborted, false);
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(t.view().rows.map((r) => r.id), ['1']);
});

test('a page past the end costs one extra request for the last page', async () => {
  const s = server();
  const t = createTable({ spec, source: s.source, query: 'team=ops&page=5' });
  const v = await t.settled();
  assert.equal(v.page, 1);
  assert.equal(v.rows.length, 9);
  assert.deepEqual(s.calls, ['team=ops&page=5', 'team=ops']);
});

test("the server's page size and problems are used", async () => {
  const s = server();
  const t = createTable({ spec, source: s.source, query: 'per_page=99' });
  const v = await t.settled();
  assert.equal(v.perPage, 25);
  // the client found the same problem, so it is shown once
  assert.deepEqual(v.problems.map((p) => [p.param, p.code]), [['per_page', 'per_page_capped']]);
  // a problem only the server found is shown too
  const u = createTable({ spec, source: remoteRows<Row>({ load: async (q) => ({ ...answer(q), ignored: [{ param: 'from', code: 'bad_value', reason: 'x' }] }) }) });
  assert.deepEqual((await u.settled()).problems.map((p) => [p.param, p.code]), [['from', 'bad_value']]);
});

test('a failed load shows the error and keeps the old rows; refresh tries again', async () => {
  let fail = false;
  const source = remoteRows<Row>({
    load: async (q) => {
      if (fail) throw new Error('Network down');
      return answer(q);
    },
  });
  const t = createTable({ spec, source, query: 'sort=id' });
  await t.settled();
  fail = true;
  t.goToPage(2);
  let v = await t.settled();
  assert.equal(v.status, 'error');
  assert.equal(v.error, 'Network down');
  assert.equal(v.rows[0].id, '1');
  fail = false;
  t.refresh();
  v = await t.settled();
  assert.equal(v.status, 'ready');
  assert.equal(v.error, undefined);
  assert.equal(v.rows[0].id, '11');
});

test('a broken answer is an error, not a crash', async () => {
  const t = createTable({ spec, source: remoteRows<Row>({ load: async () => ({ rows: 'x' }) as never }) });
  const v = await t.settled();
  assert.equal(v.status, 'error');
});

test("'more' paging asks only for the next page and keeps the earlier ones", async () => {
  const s = server();
  const t = createTable({ spec, source: s.source, query: 'sort=id', paging: 'more' });
  await t.settled();
  t.loadMore();
  const v = await t.settled();
  assert.equal(v.rows.length, 20);
  assert.deepEqual([v.from, v.to], [1, 20]);
  assert.deepEqual(s.calls, ['sort=id', 'sort=id&page=2']);
  t.setFilter('team', 'dev');
  const w = await t.settled();
  assert.deepEqual(s.calls.at(-1), 'team=dev&sort=id');
  assert.equal(w.rows.length, 10);
});

test("'more' paging from a query loads every page up to it", async () => {
  const s = server();
  const t = createTable({ spec, source: s.source, query: 'sort=id&page=3', paging: 'more' });
  const v = await t.settled();
  assert.equal(v.rows.length, 30);
  assert.deepEqual(s.calls, ['sort=id', 'sort=id&page=2', 'sort=id&page=3']);
});

test('CSV of all matching rows asks for maxSize rows at a time', async () => {
  const s = server();
  const t = createTable({ spec, source: s.source, query: 'sort=id' });
  await t.settled();
  const csv = await t.exportCsv({ rows: 'matching' });
  assert.equal(csv.split('\r\n').length, 42);
  assert.deepEqual(s.calls.slice(1), ['sort=id&per_page=25', 'sort=id&page=2&per_page=25']);
});

test('selection works by id across server pages', async () => {
  const s = server();
  const t = createTable({ spec, source: s.source, query: 'sort=id' });
  await t.settled();
  t.selectAllMatching();
  t.unselect(['2']);
  t.goToPage(2);
  const v = await t.settled();
  assert.deepEqual(v.selection, { count: 39, page: 'all', allMatching: true });
});

test('destroy aborts a running load and stops listening', async () => {
  const s = server({ delay: () => 20 });
  const t = createTable({ spec, source: s.source });
  let calls = 0;
  t.subscribe(() => calls++);
  t.destroy();
  assert.equal(s.signals[0]?.aborted, true);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(calls, 0);
});

// ------------------------------------------------------------------ an answer already on the page (a table PHP printed)

test('an answer already on the page is shown at once and nothing is asked until the state changes', async () => {
  const s = server();
  const printed = answer('sort=id&page=2');
  const t = createTable({ spec, source: s.source, query: 'sort=id&page=2', answer: printed });
  const v = t.view();
  assert.equal(v.status, 'ready');
  assert.deepEqual(v.rows.map((r) => r.id), ['11', '12', '13', '14', '15', '16', '17', '18', '19', '20']);
  assert.deepEqual([v.page, v.pages, v.from, v.to, v.total], [2, 4, 11, 20, 40]);
  assert.equal(t.toQuery(), 'sort=id&page=2');
  t.fromQuery('?page=2&sort=id'); // the same state in another order, as an address can be
  assert.equal((await t.settled()).rows.length, 10);
  assert.deepEqual(s.calls, []);
  t.goToPage(3);
  const next = await t.settled();
  assert.deepEqual(s.calls, ['sort=id&page=3']);
  assert.equal(next.rows[0].id, '21');
});

test('more paging over a printed first page asks for nothing, and Show more asks for the next page only', async () => {
  const s = server();
  const t = createTable({ spec, source: s.source, query: 'sort=id', answer: answer('sort=id') });
  t.setPagingMode('more');
  assert.equal(t.view().status, 'ready');
  assert.deepEqual(s.calls, []);
  t.loadMore();
  const v = await t.settled();
  assert.deepEqual(s.calls, ['sort=id&page=2']);
  assert.deepEqual([v.from, v.to, v.rows.length], [1, 20, 20]);
  t.setPagingMode('pages'); // back to pages: page 2 is held
  const p = await t.settled();
  assert.deepEqual(s.calls, ['sort=id&page=2']);
  assert.deepEqual([p.page, p.from, p.to], [2, 11, 20]);
});

test('more paging over a printed later page asks for the pages before it', async () => {
  const s = server();
  const t = createTable({ spec, source: s.source, query: 'sort=id&page=3', answer: answer('sort=id&page=3') });
  t.setPagingMode('more');
  const v = await t.settled();
  assert.deepEqual(s.calls.slice(0, 2), ['sort=id', 'sort=id&page=2']);
  assert.deepEqual([v.from, v.to], [1, 30]);
});

test('going back to a held page drops a load still running for another page', async () => {
  const s = server({ delay: () => 30 });
  const t = createTable({ spec, source: s.source, query: 'sort=id', answer: answer('sort=id') });
  t.goToPage(2);
  assert.equal(t.view().status, 'loading');
  t.goToPage(1);
  const v = await t.settled();
  assert.equal(v.status, 'ready');
  assert.equal(s.signals[0]?.aborted, true);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual([t.view().page, t.view().rows[0].id], [1, '1']);
});

test('a broken answer on the page throws, and an answer with local rows is refused', () => {
  assert.throws(() => createTable({ spec, source: server().source, answer: { rows: [], total: -1, page: 1, perPage: 10 } }), /total/);
  assert.throws(() => createTable({ spec, source: localRows(rows), answer: answer('') }), /server rows/);
});
