// SPDX-License-Identifier: MIT
// Runs every shared case of spec/cases through the Node adapter on real databases: SQLite always, MySQL 8 and PostgreSQL 16
// when PLAIDGRID_MYSQL and PLAIDGRID_POSTGRES give their addresses. Each case runs twice: once as a server would answer the
// browser's address straight away, and once through the core's remoteRows, the way the web table uses it.
// Skips are in cases.skip.json: a tag for the cases no server can run, and case ids per dialect, each with a reason. An id
// that is skipped but passes, or that names no case, fails the run.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { compareDecimal, createTable, defineTable, pageCount, pageWindow, remoteRows, writeQuery } from '@plaidgrid/core';
import { readEdit, readQuery, respond, sqlPieces, updateSql } from '../src/index.ts';
import type { ServerQuery } from '../src/index.ts';
import { peopleTable, specDir, wanted } from './db.ts';
import type { Db } from './db.ts';

const table = defineTable(peopleTable);
type Skip = { id?: string; tag?: string; reason: string };
const skips: Record<string, Skip[]> = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'cases.skip.json'), 'utf8'));

interface Case {
  id: string;
  query: string;
  body?: unknown; // an edit case
  steps?: unknown[];
  expect: Record<string, unknown>;
  tags: string[];
}

const cases: Case[] = [];
for (const file of readdirSync(join(specDir, 'cases')).filter((f) => f.endsWith('.json')).sort()) {
  cases.push(...(JSON.parse(readFileSync(join(specDir, 'cases', file), 'utf8')) as { cases: Case[] }).cases);
}
const ids = new Set(cases.map((c) => c.id));
const edits = cases.filter((c) => 'body' in c);

/** One request, answered the way a v1 server does it with the adapter. */
async function serve(db: Db, query: ServerQuery) {
  const sql = sqlPieces(table, query, { dialect: db.dialect });
  const where = sql.where ? ' WHERE ' + sql.where : '';
  const [{ n }] = await db.all('SELECT COUNT(*) AS n FROM people' + where, sql.values);
  const rows = await db.all('SELECT * FROM people' + where + ' ORDER BY ' + sql.orderBy + ' LIMIT ' + sql.limit + ' OFFSET ' + sql.offset, sql.values);
  return respond(query, rows, n as number);
}

function check(c: Case, got: Record<string, unknown>): void {
  const e = c.expect;
  assert.deepEqual(got.ids, (e.ids as unknown[]).map(Number), 'ids');
  for (const key of ['total', 'page', 'perPage', 'pages', 'from', 'to', 'window', 'ignored', 'query']) {
    if (key in e) assert.deepEqual(got[key], e[key], key);
  }
}

async function direct(db: Db, c: Case): Promise<void> {
  const first = readQuery(table, c.query);
  let query = first;
  let answer = await serve(db, query);
  const pages = pageCount(answer.total, answer.perPage);
  if (answer.page > pages && answer.total > 0) {
    // As the core does: a page past the end is asked for again as the last page.
    query = readQuery(table, writeQuery(table, { ...first.state, page: pages }));
    answer = await serve(db, query);
  }
  const page = answer.page;
  check(c, {
    ids: answer.rows.map((r) => Number(r.id)),
    total: answer.total,
    page,
    perPage: answer.perPage,
    pages,
    from: answer.total === 0 ? 0 : (page - 1) * answer.perPage + 1,
    to: answer.total === 0 ? 0 : Math.min(answer.total, page * answer.perPage),
    window: pageWindow(page, pages),
    ignored: (answer.ignored ?? []).map((p) => ({ param: p.param, code: p.code })),
    query: query.query,
  });
}

/** Texts that a database or a driver could read in its own way, as the allowed values of a column. */
async function anyList(db: Db): Promise<void> {
  const allowed = ["it's", 'a\\b', 'what?', '10:30 :x', '$1 "x"', '50%', 'Élan', "x' OR 1=1 --", 'low', 'end\\'];
  const values = ['zzz', null, ...allowed.slice().sort(), 'aaa'];
  const mark = (i: number) => (db.dialect === 'postgres' ? '$' + i : '?');
  for (let i = 0; i < values.length; i++) await db.all('INSERT INTO people (id, team) VALUES (' + mark(1) + ', ' + mark(2) + ')', [101 + i, values[i]]);
  try {
    const spec = defineTable({ v: 1, rowId: 'id', columns: [{ id: 'id', title: 'ID', kind: 'int' }, { id: 'team', title: 'Team', kind: 'text', allowed, sortable: true, sortBy: 'allowed' }], filters: [{ name: 'from', column: 'id', op: 'gte' }] });
    for (const [sort, want] of [['team', [...allowed, 'aaa', 'zzz', null]], ['-team', [...allowed.slice().reverse(), 'zzz', 'aaa', null]]] as const) {
      const sql = sqlPieces(spec, readQuery(spec, 'from=101&sort=' + sort), { dialect: db.dialect });
      const got = await db.all('SELECT team FROM people WHERE ' + sql.where + ' ORDER BY ' + sql.orderBy, sql.values);
      assert.deepEqual(got.map((r) => r.team), want, sort);
    }
  } finally {
    await db.all('DELETE FROM people WHERE id > 100', []);
  }
}

async function throughCore(db: Db, c: Case): Promise<void> {
  const source = remoteRows<Record<string, unknown>>({ load: (text) => serve(db, readQuery(table, text)) });
  const t = createTable({ spec: table, source, locale: 'en', query: c.query });
  const v = await t.settled();
  assert.equal(v.status, 'ready', v.error);
  check(c, {
    ids: v.rows.map((r) => Number(r.id)),
    total: v.total,
    page: v.page,
    perPage: v.perPage,
    pages: v.pages,
    from: v.from,
    to: v.to,
    window: v.window,
    ignored: v.problems.map((p) => ({ param: p.param, code: p.code })),
    query: t.toQuery(),
  });
  t.destroy();
}

test('edit cases: read as the browser reads them', () => {
  for (const c of edits) {
    const e = readEdit(table, c.body);
    assert.deepEqual({ id: e.id, changes: e.changes, problems: e.problems.map((p) => ({ column: p.column, code: p.code })) }, c.expect, c.id);
    assert.equal(e.ok, (c.expect.problems as unknown[]).length === 0, c.id);
  }
});

/** Saves a case's change and reads the row back: the database holds what was asked. */
async function save(db: Db, c: Case): Promise<void> {
  const edit = readEdit(table, c.body);
  const sql = updateSql(table, edit, { dialect: db.dialect });
  await db.all('UPDATE people SET ' + sql.set + ' WHERE ' + sql.where, sql.values);
  const rows = await db.all('SELECT * FROM people WHERE id = ' + (db.dialect === 'postgres' ? '$1' : '?'), [edit.id]);
  const got = respond(readQuery(table, ''), rows, 1).rows[0] as Record<string, unknown>;
  for (const [column, value] of Object.entries(edit.changes)) {
    const kind = table.columns.find((x) => x.id === column)!.kind;
    const held = got[column];
    if (value === null) assert.equal(held, null, column);
    else if (kind === 'decimal') assert.equal(compareDecimal(String(held).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''), value), 0, column + ': ' + String(held));
    else assert.equal(String(held), value, column);
  }
}

for (const target of wanted()) {
  const list = skips[target.dialect] ?? [];
  test(target.dialect + ': cases.skip.json names only cases that exist, each with a reason', () => {
    for (const s of list.concat(skips.all ?? [])) {
      assert.ok(typeof s.reason === 'string' && s.reason.length > 0, 'no reason for ' + (s.id ?? s.tag));
      if (s.id !== undefined) assert.ok(ids.has(s.id), 'no case ' + s.id);
    }
  });
  if (target.missing !== undefined) {
    test(target.dialect + ': shared cases', (t) => {
      if (process.env.PLAIDGRID_REQUIRE_DBS === '1') assert.fail(target.missing);
      t.skip(target.missing);
    });
    continue;
  }
  test(target.dialect + ': shared cases', async (t) => {
    const db = await target.open();
    try {
      for (const c of cases) {
        const tagSkip = (skips.all ?? []).find((s) => s.tag !== undefined && c.tags.indexOf(s.tag) >= 0);
        if (tagSkip !== undefined || 'body' in c || (c.steps !== undefined && c.steps.length > 0)) continue;
        const skip = list.find((s) => s.id === c.id);
        await t.test(c.id, async () => {
          const run = async () => {
            await direct(db, c);
            await throughCore(db, c);
          };
          if (skip === undefined) return run();
          await assert.rejects(run(), undefined, 'skipped on ' + target.dialect + ' as "' + skip.reason + '" but it passes: remove it from cases.skip.json');
        });
      }
      await t.test('sortBy allowed keeps the order of any list, whatever signs are in it', () => anyList(db));
      // then the changes that can be saved, which leave the table changed
      for (const c of edits) {
        const e = c.expect as { changes: Record<string, unknown>; problems: unknown[] };
        // the age column here is a 32-bit INTEGER, too small for the 18-digit case
        if (e.problems.length > 0 || c.id === 'edit.int-of-18-digits') continue;
        await t.test(c.id, () => save(db, c));
      }
    } finally {
      await db.close();
    }
  });
}
