// SPDX-License-Identifier: MIT
// The Node adapter's own promises: the SQL text holds only checked column names, every value is a parameter, each dialect gets
// its placeholders, casts and empty-last order, and respond() puts driver values in the form the core reads.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineTable } from '@plaidgrid/core';
import { enhanceAttributes, escapeLike, pagination, readQuery, respond, sqlPieces } from '../src/index.ts';

const spec = defineTable({
  v: 1,
  rowId: 'id',
  columns: [
    { id: 'id', title: 'ID', kind: 'int', sortable: true },
    { id: 'client', title: 'Client', kind: 'text', sortable: true, searchable: true, dbColumn: 'c.name' },
    { id: 'note', title: 'Note', kind: 'text', searchable: true },
    { id: 'amount', title: 'Amount', kind: 'decimal', sortable: true },
    { id: 'due', title: 'Due', kind: 'date', sortable: true },
    { id: 'paid', title: 'Paid', kind: 'bool', sortable: true },
    { id: 'status', title: 'Status', kind: 'text', allowed: ['open', 'late', 'paid'] },
  ],
  filters: [
    { name: 'status', column: 'status', op: 'in' },
    { name: 'from', column: 'due', op: 'gte' },
    { name: 'min', column: 'amount', op: 'gte' },
    { name: 'ids', column: 'id', op: 'in' },
    { name: 'paid', column: 'paid', op: 'eq' },
    { name: 'client', column: 'client', op: 'starts' },
  ],
  sort: { default: '-due' },
  paging: { size: 20, maxSize: 50 },
});

test('mysql: backtick names, ? placeholders, casts for numbers, 1 and 0 for yes and no', () => {
  const q = readQuery(spec, 'q=50%25_off&status=open,late&min=10.50&ids=7&paid=yes&client=An&sort=client,-amount&page=3&per_page=10');
  const sql = sqlPieces(spec, q, { dialect: 'mysql' });
  assert.equal(
    sql.where,
    "(`c`.`name` LIKE ? ESCAPE '!' OR `note` LIKE ? ESCAPE '!') AND `status` IN (?, ?) AND `amount` >= CAST(? AS DECIMAL(24,6)) AND `id` IN (CAST(? AS SIGNED)) AND `paid` = ? AND `c`.`name` LIKE ? ESCAPE '!'",
  );
  assert.deepEqual(sql.values, ['%50!%!_off%', '%50!%!_off%', 'open', 'late', '10.5', '7', 1, 'An%']);
  assert.equal(sql.orderBy, "(`c`.`name` IS NULL OR `c`.`name` = ''), `c`.`name` ASC, (`amount` IS NULL), `amount` DESC, `id` ASC");
  assert.equal(sql.limit, 10);
  assert.equal(sql.offset, 20);
});

test('postgres: numbered placeholders from a chosen start, ILIKE, NULLS LAST, true and false', () => {
  const q = readQuery(spec, 'q=ann&paid=0&from=2026-01-01&ids=1,2');
  const sql = sqlPieces(spec, q, { dialect: 'postgres', firstPlaceholder: 3 });
  assert.equal(sql.where, `("c"."name" ILIKE $3 ESCAPE '!' OR "note" ILIKE $4 ESCAPE '!') AND "due" >= $5 AND "id" IN (CAST($6 AS BIGINT), CAST($7 AS BIGINT)) AND "paid" = $8`);
  assert.deepEqual(sql.values, ['%ann%', '%ann%', '2026-01-01', '1', '2', false]);
  assert.equal(sql.orderBy, '"due" DESC NULLS LAST, "id" ASC');
  assert.deepEqual(sqlPieces(spec, q, { dialect: 'pgsql' }).where.slice(0, 22), '("c"."name" ILIKE $1 E');
});

test('sqlite: double-quoted names and casts', () => {
  const q = readQuery(spec, 'min=-0.5&ids=3&sort=paid');
  const sql = sqlPieces(spec, q, { dialect: 'sqlite' });
  assert.equal(sql.where, '"amount" >= CAST(? AS NUMERIC) AND "id" IN (CAST(? AS INTEGER))');
  assert.equal(sql.orderBy, '("paid" IS NULL), "paid" ASC, "id" ASC');
});

test('nothing asked: no conditions, the default sort and the first page', () => {
  const sql = sqlPieces(spec, readQuery(spec, ''), { dialect: 'mysql' });
  assert.deepEqual(sql, { where: '', values: [], orderBy: '(`due` IS NULL), `due` DESC, `id` ASC', limit: 20, offset: 0 });
});

test('sortBy allowed: the place in the list, before the text itself', () => {
  const level = defineTable({ v: 1, rowId: 'id', columns: [{ id: 'id', title: 'ID', kind: 'int' }, { id: 'level', title: 'Level', kind: 'text', allowed: ['low', "it's?"], sortable: true, sortBy: 'allowed' }] });
  const order = (query: string, dialect: 'mysql' | 'postgres' | 'sqlite') => sqlPieces(level, readQuery(level, query), { dialect }).orderBy;
  assert.equal(order('sort=level', 'mysql'), "(`level` IS NULL OR `level` = ''), CASE `level` WHEN 'low' THEN 0 WHEN _utf8mb4 0x697427733f THEN 1 ELSE 2 END, `level` ASC, `id` ASC");
  assert.equal(order('sort=-level', 'postgres'), `("level" IS NULL OR "level" = ''), CASE "level" WHEN E'it\\u0027s\\u003f' THEN 0 WHEN 'low' THEN 1 ELSE 2 END, "level" DESC, "id" ASC`);
  assert.equal(order('sort=level', 'sqlite'), `("level" IS NULL OR "level" = ''), CASE "level" WHEN 'low' THEN 0 WHEN ('i' || 't' || char(39) || 's' || char(63)) THEN 1 ELSE 2 END, "level" ASC, "id" ASC`);
});

test("a visitor's text never reaches the SQL text", () => {
  const evil = "x') OR 1=1; DROP TABLE invoices; --";
  const q = readQuery(spec, { q: evil, client: evil, sort: 'id;DROP', 'id`': '1', status: 'open' });
  for (const dialect of ['mysql', 'postgres', 'sqlite'] as const) {
    const sql = sqlPieces(spec, q, { dialect });
    const text = sql.where + ' ' + sql.orderBy;
    assert.ok(!/DROP|1=1/.test(text), text);
    assert.ok(sql.values.includes('%' + evil + '%'));
  }
  assert.deepEqual(
    q.problems.map((p) => p.code),
    ['bad_sort'],
  );
});

test('the problems and the normal form come with the query', () => {
  const q = readQuery(spec, 'status=open,gone&per_page=500&page=x&unknown=1&pg_v=2&min=010.50');
  assert.deepEqual(
    q.problems.map((p) => [p.param, p.code]),
    [
      ['status', 'not_allowed'],
      ['page', 'bad_page'],
      ['per_page', 'per_page_capped'],
    ],
  );
  assert.equal(q.query, 'min=10.5&per_page=50');
  assert.ok(Object.isFrozen(q) && Object.isFrozen(q.state));
});

test('respond: response format v1, with driver values put in the form the core reads', () => {
  const q = readQuery(spec, 'page=2&per_page=7&status=nope');
  const due = new Date(2026, 11, 30); // a DATE from a driver: midnight on this computer's clock
  const out = respond(q, [{ id: 10n, client: 'Ann', amount: 1250000, due, paid: 1, extra: 'kept' }, { id: '11', client: null, amount: '12.50', due: '2026-12-31', paid: 'f', extra: null }], '133');
  assert.deepEqual(out, {
    v: 1,
    rows: [
      { id: 10, client: 'Ann', amount: '1250000', due: '2026-12-30', paid: true, extra: 'kept' },
      { id: 11, client: null, amount: '12.50', due: '2026-12-31', paid: false, extra: null },
    ],
    total: 133,
    page: 2,
    perPage: 7,
    ignored: [{ param: 'status', code: 'not_allowed', reason: 'not one of the allowed values' }],
  });
  assert.equal(respond(q, [{ amount: 1e-7, id: 9007199254740993n }], 1).rows[0].amount, '0.0000001');
  assert.equal(respond(q, [{ id: 9007199254740993n }], 1).rows[0].id, '9007199254740993');
  assert.doesNotThrow(() => JSON.stringify(respond(q, [{ id: 9007199254740993n }], 1)));
  assert.throws(() => respond(q, [], -1), TypeError);
  assert.throws(() => respond(q, [], 'many'), TypeError);
});

test('pagination: the window for a pager the server prints, moved to the last page past the end', () => {
  assert.deepEqual(pagination(readQuery(spec, 'page=5'), 133), { page: 5, pages: 7, perPage: 20, total: 133, from: 81, to: 100, window: [1, 2, 3, 4, 5, 6, 7] });
  assert.deepEqual(pagination(readQuery(spec, 'page=40'), 133).page, 7);
  assert.deepEqual(pagination(readQuery(spec, ''), 0), { page: 1, pages: 1, perPage: 20, total: 0, from: 0, to: 0, window: [1] });
});

test('wrong use throws at once', () => {
  const q = readQuery(spec, '');
  assert.throws(() => sqlPieces(spec, q, { dialect: 'oracle' as never }), TypeError);
  assert.throws(() => sqlPieces(spec, {} as never, { dialect: 'mysql' }), TypeError);
  assert.throws(() => sqlPieces(spec, q, { dialect: 'postgres', firstPlaceholder: 0 }), TypeError);
  assert.throws(() => readQuery({ v: 2 }, ''), /v: must be 1/);
});

test('escapeLike makes %, _ and ! plain', () => {
  assert.equal(escapeLike('50%_off!'), '50!%!_off!!');
});

test('enhanceAttributes: the source, the total and the printed query, escaped and moved to the last page past the end', () => {
  assert.equal(enhanceAttributes(readQuery(spec, 'page=40'), 133, '/api/invoices?x=1&y="2"'), 'data-pg-src="/api/invoices?x=1&amp;y=&quot;2&quot;" data-pg-total="133" data-pg-query="page=7"');
  assert.equal(enhanceAttributes(readQuery(spec, ''), 0n, '/api'), 'data-pg-src="/api" data-pg-total="0" data-pg-query=""');
});
