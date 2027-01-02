// SPDX-License-Identifier: MIT
// Editing, pinned columns, dragging headers and endless scrolling on the web table, in happy-dom.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTable, defineTable, localRows, remoteRows } from '@plaidgrid/core';
import type { Change, TableSpec } from '@plaidgrid/core';
import { enhance, mount } from '@plaidgrid/dom';
import { $, click, key, page, people, peopleSpec, peopleTable, texts } from './helpers.ts';
import type { Person } from './helpers.ts';

const copy = (): Person[] => structuredClone(people);
const byId = (rows: Person[] = copy()) => peopleTable(rows, 'sort=id');
const pencil = (host: HTMLElement, id: number, column: string) => $(host, '[data-pg-key="edit:' + column + ':' + id + '"]');
const cellText = (host: HTMLElement, id: number, column: string) => ($(host, 'tr[data-pg-id="' + id + '"] [data-pg-cell="' + column + '"]').textContent ?? '').trim();
const editorInput = (host: HTMLElement) => $(host, '[data-pg-key="editor-input"]') as HTMLInputElement;
const tick = () => new Promise<void>((done) => setTimeout(done, 0));

function type(input: HTMLElement, value: string): void {
  (input as HTMLInputElement).value = value;
}
/** Sends the form an element is in, as Enter in an input does, and waits for the save. */
async function send(input: HTMLElement): Promise<void> {
  const form = input.closest('form')!;
  const win = input.ownerDocument.defaultView as unknown as { Event: typeof Event };
  form.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
}

test('each editable cell has an edit button named after its column and row; read-only columns and tables have none', () => {
  const { host } = page();
  mount(host, byId(), { caption: 'People' });
  const b = pencil(host, 1, 'age');
  assert.equal(b.getAttribute('aria-label'), 'Edit Age of Ann Lee');
  assert.equal(b.getAttribute('title'), 'Edit Age of Ann Lee');
  assert.ok(b.querySelector('svg[aria-hidden="true"] path'), 'an icon, not words');
  assert.equal(host.querySelector('[data-pg-key="edit:city:1"]'), null);
  assert.equal(host.querySelector('[data-pg-key="edit:id:1"]'), null);

  const off = page();
  mount(off.host, byId(), { caption: 'People', editing: false });
  assert.equal(off.host.querySelectorAll('.pg-edit').length, 0);

  const server = page();
  const table = createTable<Person>({ spec: defineTable(peopleSpec), source: remoteRows({ load: async () => ({ rows: copy().slice(0, 3), total: 3, page: 1, perPage: 10 }) }) });
  mount(server.host, table, { caption: 'People' });
  assert.equal(server.host.querySelectorAll('.pg-edit').length, 0, 'server rows cannot be edited without save');
});

test('the button opens an input in the cell; Enter saves, says so and gives the focus back', async () => {
  const { host, doc } = page();
  const rows = copy();
  const table = byId(rows);
  const stored: Change<Person>[] = [];
  mount(host, table, { caption: 'People', onEdit: (change) => stored.push(change) });
  click(pencil(host, 1, 'age'));
  const input = editorInput(host);
  assert.equal(doc.activeElement, input);
  assert.equal(input.value, '30');
  assert.equal(input.getAttribute('aria-label'), 'Edit Age of Ann Lee');
  assert.equal(input.getAttribute('inputmode'), 'numeric');
  assert.equal(host.querySelector('[data-pg-key="edit:age:1"]'), null, 'the button makes way for the editor');
  type(input, '31');
  await send(input);
  assert.equal(host.querySelector('.pg-editor'), null);
  assert.equal(cellText(host, 1, 'age'), '31');
  assert.equal(doc.activeElement, pencil(host, 1, 'age'));
  assert.equal($(host, '[role="status"]').textContent, 'Saved');
  assert.equal(rows[0].age, 30, 'the caller\'s rows are not changed');
  assert.deepEqual(stored.map((c) => [c.id, c.changes, c.row.age]), [['1', { age: 31 }, 31]]);
});

test('Escape and the cancel button leave the value; a value left as it was is not saved', async () => {
  const { host, doc } = page();
  let saves = 0;
  const table = createTable<Person>({ spec: defineTable(peopleSpec), source: localRows(copy()), locale: 'en-US', query: 'sort=id', save: () => void saves++ });
  mount(host, table, { caption: 'People' });
  click(pencil(host, 1, 'age'));
  type(editorInput(host), '99');
  key(editorInput(host), 'Escape');
  assert.equal(host.querySelector('.pg-editor'), null);
  assert.equal(cellText(host, 1, 'age'), '30');
  assert.equal(doc.activeElement, pencil(host, 1, 'age'));
  click(pencil(host, 1, 'age'));
  type(editorInput(host), '99');
  click($(host, '[data-pg-key="editor-cancel"]'));
  assert.equal(cellText(host, 1, 'age'), '30');
  click(pencil(host, 1, 'age'));
  await send(editorInput(host));
  assert.equal(saves, 0);
  assert.equal(host.querySelector('.pg-editor'), null);
});

test('a wrong value is explained by the input and nothing is saved', async () => {
  const { host, doc } = page();
  const table = byId();
  mount(host, table, { caption: 'People' });
  click(pencil(host, 1, 'age'));
  const input = editorInput(host);
  type(input, '30.5');
  await send(input);
  const error = $(host, '.pg-edit-error');
  assert.equal(error.textContent, 'Enter a whole number, such as 1250.');
  assert.equal(error.getAttribute('role'), 'alert');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(input.getAttribute('aria-describedby'), error.id);
  assert.equal(doc.activeElement, input);
  assert.equal(table.view().rows[0].row.age, 30);
  click(pencil(host, 1, 'name'));
  type(editorInput(host), '   ');
  await send(editorInput(host));
  assert.equal($(host, '.pg-edit-error').textContent, 'This cannot be empty.');
  assert.equal(host.querySelectorAll('.pg-editor').length, 1, 'one editor at a time');
});

test('lists for allowed values and yes/no, with an empty choice only where the value may be empty', async () => {
  const { host } = page();
  const table = byId();
  mount(host, table, { caption: 'People', valueLabels: { team: { support: 'Helpdesk' } } });
  const choices = () => texts(host, '.pg-editor option');
  click(pencil(host, 1, 'team'));
  assert.deepEqual(choices(), ['(none)', 'sales', 'Helpdesk', 'ops', 'dev']);
  click(pencil(host, 1, 'status'));
  assert.deepEqual(choices(), ['active', 'away', 'left', 'new']);
  click(pencil(host, 1, 'remote'));
  assert.deepEqual(choices(), ['(none)', 'Yes', 'No']);
  const select = editorInput(host);
  type(select, 'false');
  await send(select);
  assert.equal(cellText(host, 1, 'remote'), 'No');
  click(pencil(host, 1, 'joined'));
  assert.equal(editorInput(host).getAttribute('type'), 'date');
  assert.equal(editorInput(host).value, '2026-01-15');
});

test('numbers are typed the way the table\'s locale writes them, and a percent as a percent', async () => {
  const { host } = page();
  const spec: TableSpec = {
    v: 1,
    rowId: 'id',
    columns: [
      { id: 'id', title: 'Id', kind: 'int' },
      { id: 'name', title: 'Name', kind: 'text', priority: 1, editable: true },
      { id: 'rate', title: 'Rate', kind: 'decimal', format: 'percent', editable: true },
      { id: 'price', title: 'Price', kind: 'decimal', editable: true },
    ],
  };
  const table = createTable({ spec, source: localRows([{ id: 1, name: 'a\nb', rate: '0.125', price: '1250.5' }]), locale: 'id-ID' });
  mount(host, table, { caption: 'Harga', messages: 'id' });
  click(pencil(host, 1, 'rate'));
  assert.equal(editorInput(host).value, '12,5');
  type(editorInput(host), '7,25');
  await send(editorInput(host));
  assert.equal(table.view().rows[0].row.rate, '0.0725');
  click(pencil(host, 1, 'price'));
  assert.equal(editorInput(host).value, '1250,5');
  type(editorInput(host), '12.5'); // a point groups thousands here, and this is no group
  await send(editorInput(host));
  assert.equal($(host, '.pg-edit-error').textContent, 'Isi angka, misalnya 12,5.');
  type(editorInput(host), '1.250.000,75');
  await send(editorInput(host));
  assert.equal(table.view().rows[0].row.price, '1250000.75');
  click(pencil(host, 1, 'name'));
  assert.equal(editorInput(host).tagName, 'TEXTAREA', 'a text with line breaks keeps them');
  assert.equal(editorInput(host).value, 'a\nb');
});

test('canEdit takes cells away; a save that refuses shows its own words', async () => {
  const { host } = page();
  const table = createTable<Person>({
    spec: defineTable(peopleSpec),
    source: localRows(copy()),
    locale: 'en-US',
    query: 'sort=id',
    save: () => {
      throw new Error('Only HR may change an age.');
    },
  });
  mount(host, table, { caption: 'People', canEdit: (row, column) => row.id !== 2 && column !== 'email' });
  assert.equal(host.querySelector('[data-pg-key="edit:age:2"]'), null);
  assert.equal(host.querySelector('[data-pg-key="edit:email:1"]'), null);
  click(pencil(host, 1, 'age'));
  type(editorInput(host), '31');
  await send(editorInput(host));
  assert.equal($(host, '.pg-edit-error').textContent, 'Only HR may change an age.');
  assert.equal(table.view().rows[0].row.age, 30);
  assert.equal(editorInput(host).readOnly, false, 'it can be corrected and sent again');
});

test('the editor stays through redraws of its row and is dropped when its row leaves', async () => {
  const { host, doc } = page();
  const table = byId();
  mount(host, table, { caption: 'People' });
  click(pencil(host, 1, 'age'));
  type(editorInput(host), '44');
  table.select(['1']);
  table.setColumnHidden('email', true); // every row is drawn again
  assert.equal(editorInput(host).value, '44');
  assert.equal(doc.activeElement, editorInput(host), 'and keeps the focus');
  table.setSearch('budi');
  assert.equal(host.querySelector('.pg-editor'), null);
});

test('double click opens the editor; with rows that open on a click, only the button does', () => {
  const { host } = page();
  mount(host, byId(), { caption: 'People' });
  const dbl = (el: Element) => {
    const win = el.ownerDocument.defaultView as unknown as { MouseEvent: typeof MouseEvent };
    el.dispatchEvent(new win.MouseEvent('dblclick', { bubbles: true }));
  };
  dbl($(host, 'tr[data-pg-id="1"] [data-pg-cell="age"]'));
  assert.ok(host.querySelector('.pg-editor'));

  const other = page();
  const opened: string[] = [];
  mount(other.host, byId(), { caption: 'People', onRowActivate: (r) => opened.push(r.id) });
  dbl($(other.host, 'tr[data-pg-id="1"] [data-pg-cell="age"]'));
  assert.equal(other.host.querySelector('.pg-editor'), null);
  click(pencil(other.host, 1, 'age'));
  click(editorInput(other.host));
  assert.deepEqual(opened, [], 'neither the button nor the editor opens the row');
});

test('cards: one button per card opens a sheet with its fields; only what changed is saved', async () => {
  const { host, doc } = page();
  const changes: unknown[] = [];
  const table = createTable<Person>({ spec: defineTable(peopleSpec), source: localRows(copy()), locale: 'en-US', query: 'sort=id', save: (c) => void changes.push(c.changes) });
  mount(host, table, { caption: 'People', layout: 'cards' });
  const open = $(host, '[data-pg-key="edit-card:1"]');
  assert.equal(open.getAttribute('aria-label'), 'Edit Ann Lee');
  click(open);
  const dialog = $(host, 'dialog[open]');
  assert.equal($(dialog, '.pg-sheet-title').textContent, 'Edit Ann Lee');
  assert.deepEqual(texts(dialog, 'label'), ['Name', 'Email', 'Team', 'Status', 'Age', 'Score', 'Joined', 'Remote', 'Note']);
  const field = (column: string) => $(dialog, '[data-pg-key="field-' + column + '"]') as HTMLInputElement;
  type(field('name'), '');
  type(field('score'), 'x');
  await send(field('name'));
  assert.equal(field('score').getAttribute('aria-invalid'), 'true', 'what cannot be read is found first');
  type(field('score'), '12.5');
  await send(field('name'));
  assert.equal(field('name').getAttribute('aria-invalid'), 'true');
  assert.ok(texts(dialog, '.pg-edit-error').includes('This cannot be empty.'));
  assert.equal(changes.length, 0);
  type(field('name'), 'Anna Lee');
  await send(field('name'));
  assert.equal(host.querySelector('dialog[open]'), null);
  assert.deepEqual(changes, [{ name: 'Anna Lee', score: '12.5' }]);
  assert.equal(texts(host, '.pg-card-title')[0], 'Anna Lee');
  assert.equal(doc.activeElement, $(host, '[data-pg-key="edit-card:1"]'), 'the focus comes back to the card');
});

test('the columns menu pins a column: it moves to the start and its cells stick', (t) => {
  const { host, win } = page();
  // header cells 100 px wide, the rest a wide screen; happy-dom shares its classes between windows, so it is put back
  const proto = (win as unknown as { HTMLElement: { prototype: HTMLElement } }).HTMLElement.prototype;
  const measure = proto.getBoundingClientRect;
  t.after(() => void (proto.getBoundingClientRect = measure));
  proto.getBoundingClientRect = function (this: HTMLElement) {
    const width = this.tagName === 'TH' ? 100 : 1200;
    return { width, left: 0, right: width, top: 0, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  };
  const table = byId();
  mount(host, table, { caption: 'People' });
  const pin = () => $(host, '.pg-column-list [data-pg-key="pin-city"]');
  assert.equal(pin().getAttribute('aria-pressed'), 'false');
  assert.equal(pin().getAttribute('aria-label'), 'Pin City');
  click(pin());
  assert.equal(table.getState().columns.pinned.city, 'start');
  assert.equal(pin().getAttribute('aria-pressed'), 'true');
  assert.equal(texts(host, '.pg-column-list label')[0], 'City');
  const head = $(host, 'th[data-pg-col="city"]');
  assert.ok(head.classList.contains('pg-pin') && head.classList.contains('pg-pin-start'));
  assert.equal(head.style.getPropertyValue('inset-inline-start'), 'var(--pg-ps1)');
  assert.equal($(host, 'thead th.pg-select').style.getPropertyValue('inset-inline-start'), 'var(--pg-ps0)', 'the check boxes stick too');
  const first = $(host, 'tbody tr[data-pg-id="1"]');
  assert.ok((first.children[1] as HTMLElement).classList.contains('pg-pin-edge'));
  const tableEl = $(host, 'table') as HTMLTableElement;
  assert.equal(tableEl.style.getPropertyValue('--pg-ps1'), '100px');
  // City is the only column of its group: the menu cannot move it up or down
  key($(host, '[data-pg-key="move-city"]'), 'ArrowUp');
  key($(host, '[data-pg-key="move-city"]'), 'ArrowDown');
  click($(host, '[data-pg-key="move-city"]'));
  click($(host, '[data-pg-key="move-id"]')); // of another group: this one is picked instead
  assert.equal($(host, '[data-pg-key="move-id"]').getAttribute('aria-pressed'), 'true');
  click($(host, '[data-pg-key="move-id"]'));
  assert.equal(table.view().headers[0].id, 'city');
  key($(host, '[data-pg-key="move-name"]'), 'ArrowUp');
  assert.deepEqual(table.view().headers.slice(0, 3).map((h) => h.id), ['city', 'name', 'id']);
  click(pin());
  assert.ok(!$(host, 'th[data-pg-col="city"]').classList.contains('pg-pin'));
});

/** Headers laid side by side, 100 px each, for the drag to measure. */
function lay(headRow: HTMLElement): void {
  Array.from(headRow.children).forEach((th, i) => {
    (th as HTMLElement).getBoundingClientRect = () => ({ left: i * 100, right: i * 100 + 100, width: 100, top: 0, bottom: 30, height: 30, x: i * 100, y: 0, toJSON: () => ({}) }) as DOMRect;
  });
}
function pointer(target: EventTarget, win: unknown, type: string, x: number): void {
  const PointerEvent = (win as { PointerEvent: new (type: string, init: object) => Event }).PointerEvent;
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: 10, pointerType: 'mouse' }));
}

test('a header dragged with the mouse moves its column; the click that follows does not sort', async () => {
  const { host, win, doc } = page();
  const table = byId();
  mount(host, table, { caption: 'People' });
  const headRow = $(host, 'thead tr');
  lay(headRow); // select 0-100, id 100-200, name 200-300, email 300-400, team 400-500
  const team = $(host, 'th[data-pg-col="team"] button');
  pointer(team, win, 'pointerdown', 450);
  pointer(doc, win, 'pointermove', 120);
  assert.ok($(host, 'th[data-pg-col="id"]').classList.contains('pg-drop-before'), 'a line shows where it lands');
  pointer(doc, win, 'pointerup', 120);
  click($(host, 'th[data-pg-col="team"] button')); // the click a browser sends right after the drag, before any timer runs
  assert.deepEqual(table.view().headers.slice(0, 3).map((h) => h.id), ['team', 'id', 'name']);
  assert.equal(table.toQuery(), 'sort=id', 'not sorted by the drag');
  await tick();
  click($(host, 'th[data-pg-col="team"] button'));
  assert.equal(table.toQuery(), 'sort=team', 'a later click sorts as ever');
  lay(headRow);
  pointer($(host, 'th[data-pg-col="id"]'), win, 'pointerdown', 250);
  pointer(doc, win, 'pointermove', 252); // a press that hardly moved is a click
  pointer(doc, win, 'pointerup', 252);
  assert.equal(table.view().headers[1].id, 'id');
});

test('a column dragged by its handle in the menu: the others make way, and it stays among its own group', async () => {
  const { host, win, doc } = page();
  const table = byId();
  table.setColumnPinned('city', 'start');
  mount(host, table, { caption: 'People' });
  const ids = () => Array.from(host.querySelectorAll('.pg-column-list li')).map((li) => li.getAttribute('data-pg-col'));
  const before = ids();
  assert.equal(before[0], 'city');
  const press = (id: string) => {
    Array.from(host.querySelectorAll<HTMLElement>('.pg-column-list li')).forEach((li, i) => {
      Object.defineProperty(li, 'offsetTop', { value: i * 40, configurable: true });
      Object.defineProperty(li, 'offsetHeight', { value: 40, configurable: true });
    });
    at($(host, '[data-pg-key="move-' + id + '"]'), 'pointerdown', 0);
  };
  const at = (target: EventTarget, type: string, y: number) => {
    const PointerEvent = (win as unknown as { PointerEvent: new (type: string, init: object) => Event }).PointerEvent;
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientY: y, pointerType: 'touch' }));
  };
  const row = (i: number) => host.querySelectorAll<HTMLElement>('.pg-column-list li')[i];
  press(before[3]!);
  at(doc, 'pointermove', -70);
  assert.ok(row(3).classList.contains('pg-lifted'));
  assert.equal(row(3).style.transform, 'translateY(-70px)');
  assert.equal(row(1).style.transform, 'translateY(40px)');
  assert.equal(row(2).style.transform, 'translateY(40px)');
  at(doc, 'pointermove', -400);
  assert.equal(row(3).style.transform, 'translateY(-80px)', 'not above the first of its group');
  assert.equal(row(0).style.transform, '');
  at(doc, 'pointerup', -400);
  click($(host, '[data-pg-key="move-' + before[3] + '"]')); // the click a browser sends after the drag
  assert.deepEqual(ids(), [before[0], before[3], before[1], before[2], ...before.slice(4)]);
  assert.equal(host.querySelectorAll('.pg-grip[aria-pressed="true"]').length, 0);
  await tick();

  // Escape puts it back
  const now = ids();
  press(now[2]!);
  at(doc, 'pointermove', 90);
  key($(host, '.pg-column-list'), 'Escape');
  at(doc, 'pointerup', 90);
  assert.deepEqual(ids(), now);
  assert.equal(row(2).style.transform, '');
});

test('endless: the next cards load when Show more comes near the screen', () => {
  const { host, win } = page();
  const watched: { callback: (entries: { isIntersecting: boolean }[]) => void; on: boolean }[] = [];
  (win as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    entry: (typeof watched)[number];
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      this.entry = { callback, on: false };
      watched.push(this.entry);
    }
    observe() {
      this.entry.on = true;
    }
    unobserve() {
      this.entry.on = false;
    }
    disconnect() {
      this.entry.on = false;
    }
  };
  const ui = mount(host, byId(), { caption: 'People', layout: 'cards', endless: true });
  const cards = () => host.querySelectorAll('ul.pg-cards > li').length;
  assert.equal(cards(), 10);
  assert.equal(watched.length, 1);
  assert.ok(watched[0].on);
  watched[0].callback([{ isIntersecting: false }]);
  assert.equal(cards(), 10);
  watched[0].callback([{ isIntersecting: true }]);
  assert.equal(cards(), 20);
  watched[0].callback([{ isIntersecting: true }]);
  watched[0].callback([{ isIntersecting: true }]);
  watched[0].callback([{ isIntersecting: true }]);
  assert.equal(cards(), 40, 'all of them, and no more');
  ui.destroy();
  assert.ok(!watched[0].on);
});

test('a printed table: a changed cell shows the new value, the others keep their printed markup', async () => {
  const { host, doc } = page();
  host.innerHTML =
    '<table id="t"><caption>People</caption><thead><tr><th data-pg-col="id">ID</th><th data-pg-col="name">Name</th><th data-pg-col="age">Age</th></tr></thead>' +
    '<tbody><tr data-pg-id="1"><td>1</td><th><a href="/1">Ann</a></th><td data-pg-value="30"><b>30 years</b></td></tr></tbody></table>';
  const spec = {
    v: 1,
    rowId: 'id',
    columns: [
      { id: 'id', title: 'ID', kind: 'int' },
      { id: 'name', title: 'Name', kind: 'text', priority: 1, editable: true },
      { id: 'age', title: 'Age', kind: 'int', editable: true },
    ],
  };
  const sent: unknown[] = [];
  const ui = enhance($(host, '#t') as HTMLTableElement, { spec: spec as TableSpec, locale: 'en-US', save: (c) => void sent.push(c.changes) });
  const root = ui.element;
  assert.equal(cellText(root, 1, 'age'), '30 years');
  click(pencil(root, 1, 'age'));
  assert.equal(editorInput(root).value, '30');
  type(editorInput(root), '31');
  await send(editorInput(root));
  assert.equal(cellText(root, 1, 'age'), '31');
  assert.ok($(root, 'tbody a[href="/1"]'), 'the name keeps its link');
  assert.deepEqual(sent, [{ age: '31' }]);
  assert.equal(doc.activeElement, pencil(root, 1, 'age'));
});
