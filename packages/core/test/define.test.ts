// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineTable, TableSpecError } from '../src/index.ts';

const base = () => ({
  v: 1,
  rowId: 'id',
  columns: [
    { id: 'id', title: 'ID', kind: 'int', sortable: true },
    { id: 'name', title: 'Name', kind: 'text', searchable: true, sortable: true },
    { id: 'status', title: 'Status', kind: 'text', allowed: ['open', 'late'] },
    { id: 'due', title: 'Due', kind: 'date', sortable: true },
  ],
  filters: [{ name: 'status', column: 'status', op: 'in' }],
  sort: { default: '-due' },
});

function fails(change: (spec: ReturnType<typeof base> & Record<string, any>) => void, field: string) {
  const spec = base() as ReturnType<typeof base> & Record<string, any>;
  change(spec);
  assert.throws(() => defineTable(spec), (e: unknown) => e instanceof TableSpecError && e.field === field, 'expected an error on ' + field);
}

test('a good definition gets its defaults', () => {
  const t = defineTable(base());
  assert.equal(t.search?.name, 'q');
  assert.equal(t.search?.maxLength, 100);
  assert.deepEqual(t.paging, { size: 20, maxSize: 100 });
  assert.deepEqual(t.sort.default, [{ column: 'due', desc: true }]);
  assert.equal(t.sort.maxColumns, 3);
  assert.equal(t.columns[0].align, 'end');
  assert.equal(t.columns[1].align, 'start');
  assert.equal(t.columns[3].format, 'date');
});

test('each mistake is named by its field', () => {
  fails((s) => (s.v = 2), 'v');
  fails((s) => (s.columns = []), 'columns');
  fails((s) => s.columns.push({ id: 'name', title: 'Again', kind: 'text' }), 'columns[4].id');
  fails((s) => (s.columns[1].id = '1name'), 'columns[1].id');
  fails((s) => (s.columns[1].kind = 'string'), 'columns[1].kind');
  fails((s) => (s.columns[1].title = ''), 'columns[1].title');
  fails((s) => ((s.columns[0] as any).searchable = true), 'columns[0].searchable');
  fails((s) => ((s.columns[0] as any).allowed = ['1']), 'columns[0].allowed');
  fails((s) => (s.columns[2].allowed = ['open', 'open']), 'columns[2].allowed[1]');
  fails((s) => (s.columns[2].allowed = [' open']), 'columns[2].allowed[0]');
  fails((s) => (s.columns[2].sortBy = 'title'), 'columns[2].sortBy');
  fails((s) => ((s.columns[0] as any).sortBy = 'allowed'), 'columns[0].sortBy');
  fails((s) => ((s.columns[1] as any).format = 'idr'), 'columns[1].format');
  fails((s) => ((s.columns[1] as any).dbColumn = 'a.b.c'), 'columns[1].dbColumn');
  fails((s) => ((s.columns[1] as any).priority = 4), 'columns[1].priority');
  fails((s) => ((s.columns[1] as any).width = 0), 'columns[1].width');
  fails((s) => ((s.columns[1] as any).editable = 'yes'), 'columns[1].editable');
  fails((s) => ((s.columns[1] as any).required = true), 'columns[1].required'); // only for an editable column
  fails((s) => ((s.columns[0] as any).editable = true), 'columns[0].editable'); // the row id
  fails((s) => ((s.columns[1] as any).pin = 'left'), 'columns[1].pin');
  fails((s) => ((s.columns[1] as any).colour = 'red'), 'columns[1].colour');
  fails((s) => (s.rowId = 'nope'), 'rowId');
  fails((s) => (s.rowId = 'due'), 'rowId');
  fails((s) => s.filters.push({ name: 'x', column: 'nope', op: 'eq' }), 'filters[1].column');
  fails((s) => s.filters.push({ name: 'x', column: 'id', op: 'contains' }), 'filters[1].op');
  fails((s) => s.filters.push({ name: 'x', column: 'name', op: 'gt' }), 'filters[1].op');
  fails((s) => s.filters.push({ name: 'sort', column: 'name', op: 'eq' }), 'filters[1].name');
  fails((s) => s.filters.push({ name: 'page', column: 'name', op: 'eq' }), 'filters[1].name');
  fails((s) => s.filters.push({ name: 'per_page', column: 'name', op: 'eq' }), 'filters[1].name');
  fails((s) => s.filters.push({ name: 'pg_v', column: 'name', op: 'eq' }), 'filters[1].name');
  fails((s) => s.filters.push({ name: 'q', column: 'name', op: 'eq' }), 'filters[1].name');
  fails((s) => s.filters.push({ name: 'status', column: 'name', op: 'eq' }), 'filters[1].name');
  fails((s) => (s.sort = { default: 'name,-due,id,status' }), 'sort.default');
  fails((s) => (s.sort = { default: 'status' }), 'sort.default');
  fails((s) => (s.sort = { default: 'due,-due' }), 'sort.default');
  fails((s) => (s.sort = { maxColumns: 4 } as any), 'sort.maxColumns');
  fails((s) => (s.paging = { size: 50, maxSize: 20 }), 'paging.maxSize');
  fails((s) => (s.paging = { size: 0 }), 'paging.size');
  fails((s) => (s.search = { name: 'sort' }), 'search.name');
  fails((s) => (s.search = { maxLength: 201 }), 'search.maxLength');
  fails((s) => (s.extra = 1), 'extra');
});

test('search needs a searchable column', () => {
  const spec: any = base();
  spec.columns[1].searchable = false;
  assert.equal(defineTable(spec).search, null);
  spec.search = { name: 'q' };
  assert.throws(() => defineTable(spec), (e: unknown) => e instanceof TableSpecError && e.field === 'search');
});

test('the definition is frozen and copied, so the caller cannot change a checked list later', () => {
  const spec: any = base();
  const t = defineTable(spec);
  spec.columns[2].allowed.push('evil');
  spec.columns[1].id = 'x"; DROP TABLE t; --';
  spec.filters[0].column = 'name';
  assert.deepEqual(t.columns[2].allowed, ['open', 'late']);
  assert.equal(t.columns[1].id, 'name');
  assert.equal(t.filters[0].column, 'status');
  assert.ok(Object.isFrozen(t) && Object.isFrozen(t.columns) && Object.isFrozen(t.columns[2]) && Object.isFrozen(t.columns[2].allowed));
  assert.ok(Object.isFrozen(t.source) && Object.isFrozen(t.source.columns[0]));
  assert.throws(() => {
    (t.columns as any).push({});
  });
});

test('defineTable on a defined table gives it back', () => {
  const t = defineTable(base());
  assert.equal(defineTable(t), t);
});
