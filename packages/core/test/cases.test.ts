// SPDX-License-Identifier: MIT
// Runs every shared case of spec/cases against the core, with the 40 invented rows in memory. Cases listed in cases.skip.json are
// skipped with their reason; an entry for a case that passes, or for a case that does not exist, fails.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createTable, defineTable, localRows, readEdit } from '../src/index.ts';
import type { Table } from '../src/index.ts';

const specDir = join(import.meta.dirname, '..', '..', '..', 'spec');
const skipFile = join(import.meta.dirname, '..', 'cases.skip.json');
const table = defineTable(JSON.parse(readFileSync(join(specDir, 'tables', 'people.table.json'), 'utf8')));
const rows: Record<string, unknown>[] = JSON.parse(readFileSync(join(specDir, 'data', 'people.json'), 'utf8'));
const skips: { id: string; reason: string }[] = JSON.parse(readFileSync(skipFile, 'utf8'));

interface Case {
  id: string;
  query: string;
  body?: unknown; // an edit case: what a server is sent
  steps?: unknown[][];
  expect: Record<string, unknown>;
  tags: string[];
}

const files = readdirSync(join(specDir, 'cases')).filter((f) => f.endsWith('.json')).sort();
const allIds = new Set<string>();

async function run(c: Case): Promise<void> {
  if ('body' in c) {
    const r = readEdit(table, c.body);
    assert.deepEqual({ id: r.id, changes: r.changes, problems: r.problems.map((p) => ({ column: p.column, code: p.code })) }, c.expect);
    return;
  }
  const t: Table<Record<string, unknown>> = createTable({ spec: table, source: localRows(rows), locale: 'en', query: c.query });
  let csv: string | undefined;
  for (const step of c.steps ?? []) {
    const [call, ...args] = step as [string, ...unknown[]];
    if (call === 'exportCsv') csv = await t.exportCsv(args[0] as never);
    else (t as unknown as Record<string, (...a: unknown[]) => void>)[call](...args);
  }
  const v = t.view();
  const e = c.expect;
  assert.deepEqual(v.rows.map((r) => r.id), (e.ids as unknown[]).map(String), 'ids');
  for (const key of ['total', 'page', 'perPage', 'pages', 'from', 'to', 'window'] as const) {
    if (key in e) assert.deepEqual(v[key], e[key], key);
  }
  if ('ignored' in e) assert.deepEqual(v.problems.map((p) => ({ param: p.param, code: p.code })), e.ignored, 'ignored');
  if ('query' in e) assert.equal(t.toQuery(), e.query, 'query');
  if ('selection' in e) {
    const s = e.selection as Record<string, unknown>;
    assert.deepEqual(
      { count: v.selection.count, page: v.selection.page, allMatching: v.selection.allMatching, selectedOnPage: v.rows.filter((r) => r.selected).map((r) => Number(r.id)) },
      s,
      'selection',
    );
  }
  if ('csv' in e) assert.equal(csv, e.csv, 'csv');
  // Reading the written query again gives the same query (the normal form is stable).
  const again = createTable({ spec: table, source: localRows(rows), locale: 'en', query: t.toQuery() });
  assert.equal(again.toQuery(), t.toQuery(), 'the normal form reads back the same');
}

for (const file of files) {
  const data = JSON.parse(readFileSync(join(specDir, 'cases', file), 'utf8')) as { cases: Case[] };
  for (const c of data.cases) {
    allIds.add(c.id);
    const skip = skips.find((s) => s.id === c.id);
    test(c.id, async () => {
      if (!skip) return run(c);
      await assert.rejects(run(c), undefined, 'skipped as "' + skip.reason + '" but it passes: remove it from cases.skip.json');
    });
  }
}

test('cases.skip.json names only cases that exist, each with a reason', () => {
  for (const s of skips) {
    assert.ok(allIds.has(s.id), 'no case ' + s.id);
    assert.ok(typeof s.reason === 'string' && s.reason.length > 0, 'no reason for ' + s.id);
  }
});

test('there are about 150 cases or more', () => {
  assert.ok(allIds.size >= 150, String(allIds.size));
});
