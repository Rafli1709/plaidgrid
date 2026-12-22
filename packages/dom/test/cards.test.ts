// SPDX-License-Identifier: MIT
// The phone card view in happy-dom: what a card shows and where, the switch by the container's width, Show more, the sort
// and filter sheets, selection, row activation, server rows, focus and both languages.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTable, defineTable, localRows, remoteRows } from '@plaidgrid/core';
import type { ServerResponse } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import { $, click, page, people, peopleSpec, peopleTable, texts } from './helpers.ts';
import type { Person } from './helpers.ts';

/** A ResizeObserver the test drives: resize(px) tells every observer the element is now that wide. */
function fakeResize(win: unknown) {
  const callbacks: ((entries: { contentRect: { width: number } }[]) => void)[] = [];
  let disconnected = 0;
  (win as { ResizeObserver: unknown }).ResizeObserver = class {
    cb: (entries: { contentRect: { width: number } }[]) => void;
    constructor(cb: (entries: { contentRect: { width: number } }[]) => void) {
      this.cb = cb;
      callbacks.push(cb);
    }
    observe() {}
    disconnect() {
      disconnected++;
    }
  };
  const frame = () => new Promise<void>((done) => (win as { requestAnimationFrame: (fn: () => void) => void }).requestAnimationFrame(() => done()));
  return {
    /** Reports the new width, then waits a frame: the table switches in the frame after the report. */
    resize: async (width: number) => {
      callbacks.forEach((cb) => cb([{ contentRect: { width } }]));
      await frame();
    },
    get disconnected() {
      return disconnected;
    },
  };
}

const headings = (host: HTMLElement) => texts(host, '.pg-card-title');
const visible = (el: Element) => el.closest('[hidden]') === null;

test('cards: a list named by the caption, one article per row labelled by its heading', () => {
  const { host } = page();
  const ui = mount(host, peopleTable(), { caption: 'People', layout: 'cards' });
  assert.equal(ui.layout(), 'cards');
  assert.equal(host.getAttribute('data-pg-layout'), 'cards');
  assert.ok(!visible($(host, 'table')), 'the table is hidden');
  const list = $(host, 'ul.pg-cards');
  assert.equal($(host, '#' + list.getAttribute('aria-labelledby')).textContent, 'People');
  const items = host.querySelectorAll('ul.pg-cards > li');
  assert.equal(items.length, 10);
  const article = $(host, 'ul.pg-cards > li > article');
  const title = $(host, '#' + article.getAttribute('aria-labelledby'));
  assert.equal(title.tagName, 'H3');
  assert.equal(title.textContent, 'Élodie Martin');
  assert.equal(items[0].getAttribute('aria-posinset'), '1');
  assert.equal(items[0].getAttribute('aria-setsize'), '40');
  // the table's controls give way to the phone bar
  assert.ok(!visible($(host, '.pg-filters')));
  assert.ok(!visible($(host, '.pg-columns')));
  assert.ok(visible($(host, '[data-pg-key="sort-sheet"]')));
  assert.ok(visible($(host, '[data-pg-key="filter-sheet"]')));
  assert.ok(!visible($(host, '.pg-pager')));
});

test('priority places each field: 1 the heading, 2 the list, 3 behind More; unset is 2 for the first three, 3 after', () => {
  const { host } = page();
  mount(host, peopleTable(), { caption: 'People', layout: 'cards' });
  const card = $(host, 'li[data-pg-id] article');
  // name is priority 1; id, email and team are the first three unset columns; note is priority 3
  const shown = Array.from(card.querySelectorAll(':scope > dl > div > dt')).map((d) => d.textContent);
  assert.ok(shown.length >= 2 && shown.every((x) => x === 'ID' || x === 'Email' || x === 'Team'), shown.join(', '));
  const more = $(card, 'details.pg-card-more');
  assert.match($(more, 'summary').textContent ?? '', /^More, Élodie Martin$/);
  const hidden = Array.from(more.querySelectorAll('dt')).map((d) => d.textContent);
  for (const t of ['Status', 'City', 'Joined']) assert.ok(hidden.includes(t), t + ' is behind More');
  // a dt and a dd per field, in column order
  assert.equal(card.querySelectorAll('dt').length, card.querySelectorAll('dd').length);
});

test('explicit priorities: two priority 1 columns share the heading; priority 2 stays on the card even after three', () => {
  const spec = defineTable({
    v: 1,
    rowId: 'id',
    columns: [
      { id: 'id', title: 'ID', kind: 'int' },
      { id: 'name', title: 'Name', kind: 'text', priority: 1 },
      { id: 'team', title: 'Team', kind: 'text', priority: 1 },
      { id: 'a', title: 'A', kind: 'text' },
      { id: 'b', title: 'B', kind: 'text' },
      { id: 'c', title: 'C', kind: 'text' },
      { id: 'd', title: 'D', kind: 'text', priority: 2 },
    ],
  });
  const { host } = page();
  const rows = [{ id: 1, name: 'Ann', team: 'ops', a: 'x', b: 'y', c: 'z', d: 'w' }];
  mount(host, createTable({ spec, source: localRows(rows) }), { caption: 'T', layout: 'cards', cardHeading: 2 });
  assert.equal($(host, 'h2.pg-card-title').textContent, 'Ann · ops');
  assert.deepEqual(texts(host, 'article > dl dt'), ['ID', 'A', 'B', 'D']);
  assert.deepEqual(texts(host, 'details dt'), ['C']);
});

test('an empty value is left out of a card; a row with no heading text is named by its id', () => {
  const spec = defineTable({ v: 1, rowId: 'id', columns: [{ id: 'id', title: 'ID', kind: 'int' }, { id: 'name', title: 'Name', kind: 'text', priority: 1 }, { id: 'city', title: 'City', kind: 'text' }] });
  const { host } = page();
  mount(host, createTable({ spec, source: localRows([{ id: 7, name: null, city: '' }]) }), { caption: 'T', layout: 'cards' });
  assert.equal($(host, '.pg-card-title').textContent, '7');
  assert.equal($(host, 'input[data-pg-key="select-7"]').getAttribute('aria-label'), 'Select 7');
  assert.deepEqual(texts(host, 'article dt'), ['ID']);
});

test('cards use the core\'s more paging: Show more adds the next page and the first new card takes the focus', () => {
  const { host, doc } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People', layout: 'cards' });
  assert.equal(table.view().paging, 'more');
  assert.equal($(host, '.pg-status').textContent, '10 of 40');
  const more = $(host, '[data-pg-key="show-more"]');
  assert.ok(visible(more));
  more.focus();
  click(more);
  assert.equal(host.querySelectorAll('ul.pg-cards > li').length, 20);
  assert.equal($(host, '.pg-status').textContent, '20 of 40');
  assert.ok(doc.activeElement === host.querySelectorAll('ul.pg-cards > li > article')[10], 'card 11 has the focus');
  assert.equal(table.toQuery(), 'page=2');
  click(more);
  click(more);
  assert.equal($(host, '.pg-status').textContent, '40 of 40');
  assert.ok(!visible(more), 'no Show more at the end');
  assert.equal(host.querySelectorAll('ul.pg-cards > li')[39].getAttribute('aria-posinset'), '40');
});

test('the switch follows the container width: cards below 640 px, the table again above, and the state is kept', async () => {
  const { host, win } = page();
  const rs = fakeResize(win);
  const table = peopleTable();
  const ui = mount(host, table, { caption: 'People' });
  assert.equal(ui.layout(), 'table');
  table.setSearch('a');
  table.sortBy('name');
  table.setFilter('status', ['active', 'away']);
  const first = table.view().rows[0].id;
  table.select([first]);
  await rs.resize(500);
  assert.equal(ui.layout(), 'cards');
  assert.equal(table.view().paging, 'more');
  assert.ok(visible($(host, 'ul.pg-cards')) && !visible($(host, 'table')));
  assert.equal(host.querySelectorAll('tbody tr').length, 0, 'the table rows are dropped');
  assert.equal(($(host, 'input[data-pg-key="select-' + first + '"]') as HTMLInputElement).checked, true);
  assert.equal(table.toQuery(), 'q=a&status=active,away&sort=name');
  assert.match($(host, '.pg-status').textContent ?? '', / of \d+ · 1 selected$/);
  assert.equal($(host, '[data-pg-key="filter-sheet"]').textContent, 'Filters (1)');
  // a little wider, still under 640: no change; then wide
  await rs.resize(630);
  assert.equal(ui.layout(), 'cards');
  await rs.resize(900);
  assert.equal(ui.layout(), 'table');
  assert.equal(table.view().paging, 'pages');
  assert.equal(host.querySelectorAll('ul.pg-cards > li').length, 0);
  assert.equal(table.toQuery(), 'q=a&status=active,away&sort=name');
  // just under 640 the table holds on for 16 px, so a scroll bar cannot flip it back and forth
  await rs.resize(630);
  assert.equal(ui.layout(), 'table');
  await rs.resize(620);
  assert.equal(ui.layout(), 'cards');
  await rs.resize(0);
  assert.equal(ui.layout(), 'cards', 'a width of 0 (not on screen) changes nothing');
  ui.destroy();
  assert.equal(rs.disconnected, 1);
});

test('the focus follows a row check box into the other layout', async () => {
  const { host, win, doc } = page();
  const rs = fakeResize(win);
  const table = peopleTable();
  mount(host, table, { caption: 'People' });
  const id = table.view().rows[2].id;
  $(host, 'tbody input[data-pg-key="select-' + id + '"]').focus();
  await rs.resize(400);
  assert.ok(doc.activeElement === $(host, 'article input[data-pg-key="select-' + id + '"]'));
  $(host, '[data-pg-key="sort-sheet"]').focus();
  await rs.resize(1000);
  assert.ok(doc.activeElement === $(host, '[data-pg-key="search"]'), 'a control the table lacks hands the focus to the search box');
});

test('cardBelow: 0 turns cards off and leaves the core\'s paging alone; layout: table forces the table', async () => {
  const { host, win } = page();
  const rs = fakeResize(win);
  const table = createTable<Person>({ spec: defineTable(peopleSpec), source: localRows(people), paging: 'more' });
  const ui = mount(host, table, { caption: 'People', cardBelow: 0 });
  await rs.resize(300);
  assert.equal(ui.layout(), 'table');
  assert.equal(table.view().paging, 'more');
  assert.ok(visible($(host, '[data-pg-key="show-more"]')), 'a table under more paging gets Show more too');
  const other = page();
  const rs2 = fakeResize(other.win);
  const ui2 = mount(other.host, peopleTable(), { caption: 'People', layout: 'table' });
  await rs2.resize(300);
  assert.equal(ui2.layout(), 'table');
  const third = page();
  const ui3 = mount(third.host, peopleTable(), { caption: 'People', layout: 'cards', cardBelow: 0 });
  assert.equal(ui3.layout(), 'cards');
});

test('the heading is the open button; a tap elsewhere on the card does not open it', () => {
  const { host } = page();
  const opened: string[] = [];
  mount(host, peopleTable(), { caption: 'People', layout: 'cards', onRowActivate: (r) => opened.push(r.id) });
  const card = $(host, 'li[data-pg-id] article');
  const open = $(card, '.pg-card-title button.pg-open');
  assert.equal(open.getAttribute('type'), 'button');
  click($(card, 'dd'));
  click(card);
  assert.deepEqual(opened, []);
  click(open);
  assert.equal(opened.length, 1);
  assert.equal(opened[0], card.closest('li')?.getAttribute('data-pg-id'));
});

test('selection: a check box per card, one for every card shown, and the select-all-matching bar', () => {
  const { host } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People', layout: 'cards' });
  const box = $(host, 'article .pg-card-select input') as HTMLInputElement;
  assert.equal(box.getAttribute('aria-label'), 'Select Élodie Martin');
  click(box);
  assert.equal(table.view().selection.count, 1);
  assert.ok($(host, 'ul.pg-cards > li').classList.contains('pg-selected'));
  const shown = $(host, '[data-pg-key="select-shown"]') as HTMLInputElement;
  assert.ok(visible(shown));
  assert.equal(shown.indeterminate, true);
  assert.equal(shown.closest('label')?.textContent?.trim(), 'Select all shown');
  click(shown);
  assert.equal(table.view().selection.count, 10);
  assert.ok(visible($(host, '[data-pg-key="select-all"]')), 'all 40 matching can be picked');
  click($(host, '[data-pg-key="show-more"]'));
  assert.equal(shown.indeterminate, true, 'ten new cards are not picked yet');
  click(shown);
  assert.equal(table.view().selection.count, 20);
});

test('the sort sheet: a native dialog, one column and its order, nothing changes until Apply', () => {
  const { host, doc } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People', layout: 'cards' });
  const button = $(host, '[data-pg-key="sort-sheet"]');
  assert.equal(button.getAttribute('aria-haspopup'), 'dialog');
  assert.match(button.textContent ?? '', /^Sort: Joined ↓, sorted descending$/);
  click(button);
  const dialog = $(host, 'dialog.pg-sheet:has([data-pg-key="sort-column"])') as HTMLDialogElement;
  assert.ok(dialog.open);
  assert.equal($(host, '#' + dialog.getAttribute('aria-labelledby')).textContent, 'Sort');
  const column = $(dialog, '[data-pg-key="sort-column"]') as HTMLSelectElement;
  const order = $(dialog, '[data-pg-key="sort-order"]') as HTMLSelectElement;
  assert.ok(doc.activeElement === column);
  assert.equal(column.value, '', 'the default order is chosen');
  assert.equal(order.disabled, true);
  // only sortable columns: email is not
  assert.ok(!Array.from(column.options).some((o) => o.value === 'email'));
  column.value = 'name';
  column.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event('change'));
  assert.equal(order.disabled, false);
  order.value = 'desc';
  assert.equal(table.toQuery(), '', 'nothing yet');
  click($(dialog, '[data-pg-key="sort-cancel"]'));
  assert.equal(dialog.open, false);
  assert.equal(table.toQuery(), '');
  assert.ok(doc.activeElement === button, 'the focus goes back to Sort');
  click(button);
  column.value = 'name';
  order.value = 'desc';
  click($(dialog, '[data-pg-key="sort-apply"]'));
  assert.equal(table.toQuery(), 'sort=-name');
  assert.equal(dialog.open, false);
  assert.match(button.textContent ?? '', /^Sort: Name ↓/);
  // back to the default order
  click(button);
  assert.equal(column.value, 'name');
  assert.equal(order.value, 'desc');
  column.value = '';
  click($(dialog, '[data-pg-key="sort-apply"]'));
  assert.equal(table.toQuery(), '');
});

test('sorting from the sheet starts the cards again from the first page', () => {
  const { host } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People', layout: 'cards' });
  click($(host, '[data-pg-key="show-more"]'));
  assert.equal(host.querySelectorAll('ul.pg-cards > li').length, 20);
  click($(host, '[data-pg-key="sort-sheet"]'));
  ($(host, '[data-pg-key="sort-column"]') as HTMLSelectElement).value = 'name';
  click($(host, '[data-pg-key="sort-apply"]'));
  assert.equal(host.querySelectorAll('ul.pg-cards > li').length, 10);
  assert.equal($(host, '.pg-status').textContent, '10 of 40');
});

test('the filter sheet holds the filter form: Apply filters and closes it, closing without Apply puts the fields back', async () => {
  const { host, doc, win } = page();
  const rs = fakeResize(win);
  const table = peopleTable();
  mount(host, table, { caption: 'People' });
  await rs.resize(360);
  const button = $(host, '[data-pg-key="filter-sheet"]');
  assert.equal(button.textContent, 'Filters');
  click(button);
  const dialog = button.ownerDocument.querySelector('dialog.pg-sheet:has(.pg-filter-form)') as HTMLDialogElement;
  assert.ok(dialog && dialog.open);
  assert.ok(dialog.contains($(host, '.pg-filter-form')), 'the one filter form moved into the sheet');
  assert.ok(dialog.contains(doc.activeElement), 'the focus is in the sheet');
  click($(dialog, 'input[data-pg-key="filter-status-left"]'));
  click($(dialog, 'button[type="submit"]'));
  assert.equal(dialog.open, false);
  assert.equal(table.toQuery(), 'status=left');
  assert.equal(button.textContent, 'Filters (1)');
  assert.ok(doc.activeElement === button);
  // an unapplied change is dropped when the sheet closes
  click(button);
  click($(dialog, 'input[data-pg-key="filter-status-new"]'));
  click($(dialog, '[data-pg-key="filter-close"]'));
  assert.equal(($(dialog, 'input[data-pg-key="filter-status-new"]') as HTMLInputElement).checked, false);
  assert.equal(table.toQuery(), 'status=left');
  // back to the table: the form goes back into its menu
  await rs.resize(1000);
  assert.ok($(host, '.pg-filters').contains($(host, '.pg-filter-form')));
});

test('a tap on the backdrop closes a sheet', () => {
  const { host } = page();
  mount(host, peopleTable(), { caption: 'People', layout: 'cards' });
  click($(host, '[data-pg-key="sort-sheet"]'));
  const dialog = $(host, 'dialog.pg-sheet[open]') as HTMLDialogElement;
  click($(dialog, '.pg-sheet-inner'));
  assert.ok(dialog.open, 'a tap inside stays');
  click(dialog);
  assert.equal(dialog.open, false);
});

test('server rows: Show more asks for the next page only, and the list is busy meanwhile', async () => {
  const asked: string[] = [];
  const load = async (query: string): Promise<ServerResponse<Person>> => {
    asked.push(query);
    const answer = createTable<Person>({ spec: defineTable(peopleSpec), source: localRows(people), query });
    const v = answer.view();
    return { v: 1, rows: v.rows.map((r) => r.row), total: v.total, page: v.page, perPage: v.perPage };
  };
  const table = createTable<Person>({ spec: defineTable(peopleSpec), source: remoteRows({ load }) });
  const { host } = page();
  mount(host, table, { caption: 'People', layout: 'cards' });
  await table.settled();
  assert.equal(host.querySelectorAll('ul.pg-cards > li').length, 10);
  asked.length = 0;
  click($(host, '[data-pg-key="show-more"]'));
  assert.equal($(host, 'ul.pg-cards').getAttribute('aria-busy'), 'true');
  assert.equal($(host, '[data-pg-key="show-more"]').getAttribute('aria-disabled'), 'true');
  await table.settled();
  assert.deepEqual(asked, ['page=2']);
  assert.equal(host.querySelectorAll('ul.pg-cards > li').length, 20);
  assert.equal($(host, 'ul.pg-cards').getAttribute('aria-busy'), 'false');
  assert.equal($(host, '.pg-status').textContent, '20 of 40');
});

test('render and value words apply on cards; cell text is set as text', () => {
  const rows = people.map((p, i) => (i === 0 ? { ...p, name: '<img src=x onerror=alert(1)>' } : p));
  const { host } = page();
  mount(host, createTable<Person>({ spec: defineTable(peopleSpec), source: localRows(rows), locale: 'en-US', query: 'sort=id' }), {
    caption: 'People',
    layout: 'cards',
    valueLabels: { team: { ops: 'Operations' } },
    render: { email: (cell) => Object.assign(host.ownerDocument.createElement('a'), { href: 'mailto:' + cell.text, textContent: cell.text }) },
  });
  assert.equal(host.querySelector('img'), null);
  assert.ok(headings(host).includes('<img src=x onerror=alert(1)>'));
  assert.ok(host.querySelector('article dd a[href^="mailto:"]'));
  assert.ok(texts(host, 'article dd').includes('Operations'));
});

test('no matching rows: a message in place of the list', () => {
  const { host } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People', layout: 'cards' });
  table.setSearch('nobody-has-this-name');
  assert.ok(!visible($(host, 'ul.pg-cards')));
  assert.ok(visible($(host, '.pg-cards-empty')));
  assert.equal($(host, '.pg-status').textContent, 'No matching rows');
});

test('Indonesian texts on the phone bar and cards', () => {
  const { host } = page();
  mount(host, peopleTable(), { caption: 'Orang', layout: 'cards', messages: 'id' });
  assert.match($(host, '[data-pg-key="sort-sheet"]').textContent ?? '', /^Urutkan/);
  assert.equal($(host, '[data-pg-key="show-more"]').textContent, 'Tampilkan lagi');
  assert.equal($(host, '.pg-status').textContent, '10 dari 40');
  assert.match($(host, 'article details summary').textContent ?? '', /^Selengkapnya, /);
});
