// SPDX-License-Identifier: MIT
// Editing through the core table (the rules for values are pinned by spec/cases/edit.json), pinned columns, and the Excel file.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { createTable, defineTable, localRows, remoteRows } from '../src/index.ts';
import type { Change, ServerResponse, TableSpec } from '../src/index.ts';
import { exportXlsx } from '../src/xlsx.ts';

const json: TableSpec = {
  v: 1,
  rowId: 'id',
  columns: [
    { id: 'id', title: 'Id', kind: 'int', sortable: true },
    { id: 'name', title: 'Name', kind: 'text', sortable: true, searchable: true, editable: true, required: true },
    { id: 'age', title: 'Age', kind: 'int', sortable: true, editable: true },
    { id: 'price', title: 'Price', kind: 'decimal', editable: true },
    { id: 'due', title: 'Due', kind: 'date', editable: true },
    { id: 'done', title: 'Done', kind: 'bool', editable: true },
    { id: 'city', title: 'City', kind: 'text' },
  ],
  filters: [{ name: 'city', column: 'city', op: 'eq' }],
  sort: { default: 'name' },
};
const spec = defineTable(json);
type Row = { id: number; name: string; age: number | null; price: string; due: string; done: boolean; city: string; seen?: string };
const people = (): Row[] => [
  { id: 1, name: 'Ann', age: 30, price: '10.50', due: '2026-01-05', done: false, city: 'Solo' },
  { id: 2, name: 'Budi', age: null, price: '99999999999999.5', due: '2026-02-01', done: true, city: 'Bogor' },
  { id: 3, name: 'Cici', age: 41, price: '1', due: '2026-03-01', done: false, city: 'Solo' },
];
const names = (t: { view(): { rows: { row: Row }[] } }): string[] => t.view().rows.map((r) => r.row.name);

test('a local edit shows the new value, keeps the caller\'s rows as they were and the row where it is', async () => {
  const rows = people();
  const table = createTable({ spec, source: localRows(rows) });
  const seen: string[] = [];
  table.subscribe((v) => seen.push(v.rows[0].row.name));
  const result = await table.edit(1, { name: '  Zed  ', age: '31' });
  assert.deepEqual(result, { ok: true, changes: { name: 'Zed', age: 31 }, problems: [] });
  assert.deepEqual(names(table), ['Zed', 'Budi', 'Cici'], 'no re-sort while the table is being edited');
  assert.equal(rows[0].name, 'Ann', 'the caller\'s row is not changed');
  assert.equal(seen.at(-1), 'Zed');
  table.sortBy('name');
  assert.deepEqual(names(table), ['Budi', 'Cici', 'Zed'], 'the next sort uses the new value');
  table.setSearch('zed');
  assert.deepEqual(names(table), ['Zed']);
  assert.match(await table.exportCsv({ rows: 'matching' }), /Zed,31/);
});

test('a new row from the caller wins over an edit; a row the save function changed itself needs no copy', async () => {
  let rows = people();
  const source = { kind: 'local' as const, get rows() { return rows; } };
  const table = createTable({ spec, source });
  await table.edit(1, { age: 50 });
  rows = [{ ...rows[0], age: 99 }, rows[1], rows[2]];
  table.refresh();
  assert.equal(table.view().rows[0].row.age, 99);

  const own = people();
  const inPlace = createTable({ spec, source: localRows(own), save: ({ changes, row }) => Object.assign(row, changes) && undefined });
  await inPlace.edit(3, { age: 12 });
  assert.equal(inPlace.view().rows[2].row, own[2], 'the caller\'s own object, not a copy');
  own[2].age = 13;
  inPlace.refresh();
  assert.equal(inPlace.view().rows[2].row.age, 13);
});

test('values are held in the type the row used, and no digit is lost', async () => {
  const table = createTable({ spec, source: localRows(people()) });
  await table.edit(1, { price: '12.5', done: 'yes', due: new Date(2027, 4, 9), age: '' });
  let row = table.view().rows[0].row;
  assert.deepEqual([row.price, row.done, row.due, row.age], ['12.5', true, '2027-05-09', null]);
  await table.edit(2, { age: '7', price: '123456789012345678' });
  row = table.view().rows[1].row;
  assert.deepEqual([row.age, row.price], [7, '123456789012345678'], 'a number where there was none, a text where a number would round');
});

test('a wrong value saves nothing; a value that is already there is not saved', async () => {
  const saved: Change<Row>[] = [];
  const table = createTable({ spec, source: localRows(people()), save: (change) => void saved.push(change) });
  const wrong = await table.edit(1, { name: ' ', age: '4.5', price: '2' });
  assert.equal(wrong.ok, false);
  assert.deepEqual(wrong.problems.map((p) => p.column + ':' + p.code), ['name:required', 'age:bad_value']);
  assert.deepEqual(await table.edit(1, { price: '10.5', done: false, name: 'Ann' }), { ok: true, changes: {}, problems: [] });
  assert.equal(saved.length, 0);
  await table.edit(1, { price: '11' });
  assert.deepEqual(saved.map((c) => [c.id, c.changes, c.row.price]), [['1', { price: '11' }, '10.50']]);
  assert.equal((await table.edit(9, { age: 1 })).problems[0].code, 'not_found');
});

test('a save that throws refuses the change and says why; what it gives back is kept', async () => {
  let refuse = true;
  const table = createTable({
    spec,
    source: localRows(people()),
    save: async ({ changes }) => {
      if (refuse) throw new Error('Only the owner may change this');
      return { seen: 'today', id: 77, name: String(changes.name).toUpperCase() };
    },
  });
  const no = await table.edit(1, { name: 'Zed' });
  assert.deepEqual(no.problems, [{ column: '', code: 'save_failed', reason: 'Only the owner may change this' }]);
  assert.equal(table.view().rows[0].row.name, 'Ann');
  refuse = false;
  const yes = await table.edit(1, { name: 'Zed' });
  assert.deepEqual(yes.changes, { name: 'ZED', seen: 'today' }, 'the row id is never changed');
  assert.equal(table.view().rows[0].id, '1');
  assert.equal(table.view().rows[0].row.seen, 'today');
});

test('changes to one row are saved one after another, in the order they were made', async () => {
  const log: string[] = [];
  let release!: () => void;
  const table = createTable({
    spec,
    source: localRows(people()),
    save: async ({ changes }) => {
      log.push('start ' + changes.age);
      if (changes.age === 1) await new Promise<void>((go) => (release = go));
      log.push('end ' + changes.age);
    },
  });
  const first = table.edit(1, { age: 1 });
  const second = table.edit(1, { age: 2 });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(log, ['start 1']);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(log, ['start 1', 'end 1', 'start 2', 'end 2']);
  assert.equal(table.view().rows[0].row.age, 2);
});

test('a programming mistake is an error: an unknown or read-only column, or server rows with no save', async () => {
  const table = createTable({ spec, source: localRows(people()) });
  await assert.rejects(table.edit(1, { nope: 1 }), /No column "nope"/);
  await assert.rejects(table.edit(1, { city: 'x' }), /not editable/);
  const remote = createTable({ spec, source: remoteRows<Row>({ load: async () => ({ rows: people(), total: 3, page: 1, perPage: 20 }) }) });
  await remote.settled();
  assert.equal(remote.view().headers.find((h) => h.id === 'name')!.editable, false, 'and the web table offers no editing');
  await assert.rejects(remote.edit(1, { name: 'x' }), /save/);
});

test('server rows: the saved row changes on screen; a load that was running is asked again', async () => {
  let asked = 0;
  let answer: (() => void) | undefined;
  const server = people();
  const load = async (): Promise<ServerResponse<Row>> => {
    asked++;
    const now = server.map((r) => ({ ...r }));
    if (asked === 2) await new Promise<void>((go) => (answer = go));
    return { rows: now, total: 3, page: 1, perPage: 20 };
  };
  const table = createTable({ spec, source: remoteRows({ load }), save: ({ id, changes }) => void Object.assign(server.find((r) => r.id === Number(id))!, changes) });
  await table.settled();
  await table.edit(1, { name: 'Anna' });
  assert.equal(table.view().rows[0].row.name, 'Anna');
  assert.equal(asked, 1);
  table.sortBy('age');
  await new Promise((r) => setTimeout(r, 0));
  await table.edit(1, { name: 'Anne' }); // while the second load is still waiting
  answer!();
  await table.settled();
  assert.equal(asked, 3);
  assert.equal(table.view().rows[0].row.name, 'Anne', 'the older answer does not bring the old name back');
});

test('pinned columns come first and last, keep their order, and are part of the saved state', () => {
  const table = createTable({ spec, source: localRows(people()) });
  const ids = () => table.view().headers.map((h) => h.id + (h.pin ? '.' + h.pin : ''));
  table.setColumnPinned('city', 'start');
  table.setColumnPinned('name', 'end');
  table.setColumnPinned('price', 'start');
  assert.deepEqual(ids(), ['price.start', 'city.start', 'id', 'age', 'due', 'done', 'name.end']);
  const state = table.getState();
  assert.deepEqual(state.columns.pinned, { city: 'start', name: 'end', price: 'start' });
  table.setColumnPinned('city', null);
  table.setColumnPinned('price', null);
  table.setColumnPinned('name', null);
  assert.deepEqual(ids(), ['id', 'name', 'age', 'price', 'due', 'done', 'city']);
  table.setState(state);
  assert.deepEqual(ids(), ['price.start', 'city.start', 'id', 'age', 'due', 'done', 'name.end']);
  assert.throws(() => table.setColumnPinned('name', 'left' as never));
  const pinned = defineTable({ ...json, columns: json.columns.map((c) => (c.id === 'age' ? { ...c, pin: 'start' as const } : c)) });
  assert.equal(createTable({ spec: pinned, source: localRows(people()) }).view().headers[0].id, 'age');
});

/** The files of a zip, unpacked, to look inside the Excel file without a library. */
function unzip(bytes: Uint8Array): Record<string, string> {
  const buf = Buffer.from(bytes);
  const out: Record<string, string> = {};
  let at = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(at + 10);
  at = buf.readUInt32LE(at + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLength = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLength);
    const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const body = buf.subarray(from, from + size);
    out[name] = (method === 8 ? inflateRawSync(body) : body).toString('utf8');
    at += 46 + nameLength;
  }
  return out;
}

test('the Excel file holds the visible columns: numbers, dates and yes/no as such, everything else as text', async () => {
  const rows = people();
  rows[0].name = '=HYPERLINK("x") <b>&';
  const table = createTable({ spec, source: localRows(rows), locale: 'en-US' });
  table.setColumnHidden('city', true);
  table.setFilter('city', 'Solo');
  const files = unzip(await exportXlsx(table, { rows: 'matching', sheet: 'a/b*c' }));
  assert.deepEqual(Object.keys(files), ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']);
  assert.match(files['xl/workbook.xml'], /<sheet name="a b c"/);
  const sheet = files['xl/worksheets/sheet1.xml'];
  assert.ok(!sheet.includes('City') && !sheet.includes('<f>'), 'no hidden column, no formula');
  assert.match(sheet, /<t xml:space="preserve">=HYPERLINK\(&quot;x&quot;\) &lt;b&gt;&amp;<\/t>/);
  assert.match(sheet, /<c r="D2" s="0"><v>10.5<\/v><\/c>/);
  assert.match(sheet, /<c r="E2" s="6"><v>46027<\/v><\/c>/); // 5 January 2026
  assert.match(sheet, /<c r="F2" t="b"><v>0<\/v><\/c>/);
  assert.match(sheet, /<autoFilter ref="A1:F3"\/>/);
  const formatted = unzip(await exportXlsx(table, { rows: 'page', formatted: true }))['xl/worksheets/sheet1.xml'];
  assert.match(formatted, /<t xml:space="preserve">Jan 5, 2026<\/t>/);
  assert.ok(!formatted.includes('<v>'));
});
