// SPDX-License-Identifier: MIT
// The web table in happy-dom: markup and ARIA, sorting by mouse and keyboard, search, selection, filters, columns, paging,
// loading and errors, the address, languages and cell safety.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createTable, defineTable, localRows, remoteRows } from '@plaidgrid/core';
import type { ServerResponse } from '@plaidgrid/core';
import { mount } from '@plaidgrid/dom';
import { $, click, key, names, page, people, peopleSpec, peopleTable, texts } from './helpers.ts';
import type { Person } from './helpers.ts';

test('draws a captioned table with sortable headers, row headers and a status line', () => {
  const { host } = page();
  mount(host, peopleTable(), { caption: 'People' });
  assert.equal($(host, 'caption').textContent, 'People');
  assert.ok(host.classList.contains('pg'));
  assert.equal(host.querySelectorAll('tbody tr[data-pg-id]').length, 10);
  // the name column (priority 1) is each row's header
  assert.equal($(host, 'tbody tr th').getAttribute('scope'), 'row');
  assert.equal(names(host)[0], 'Élodie Martin');
  // the default sort is -joined: its header says so, the others carry no aria-sort
  assert.equal($(host, 'th[data-pg-col="joined"]').getAttribute('aria-sort'), 'descending');
  assert.equal(host.querySelectorAll('th[aria-sort]').length, 1);
  // email is not sortable: plain text, no button
  assert.equal(host.querySelector('th[data-pg-col="email"] button'), null);
  assert.equal($(host, '.pg-status').getAttribute('aria-live'), 'polite');
  assert.equal($(host, '.pg-status').textContent, '1–10 of 40');
  // a hidden-by-default column? none in people; every shown column has a <col>
  assert.equal(host.querySelectorAll('col').length, host.querySelectorAll('thead th').length);
});

test('a header click sorts; Shift-click and Shift+Enter add a second column', () => {
  const { host } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People' });
  click($(host, 'th[data-pg-col="team"] button'));
  assert.equal($(host, 'th[data-pg-col="team"]').getAttribute('aria-sort'), 'ascending');
  assert.equal(table.toQuery(), 'sort=team');
  click($(host, 'th[data-pg-col="age"] button'), { shiftKey: true });
  assert.equal(table.toQuery(), 'sort=team,age');
  // the second column says its place to a screen reader; aria-sort stays on the first only
  assert.match($(host, 'th[data-pg-col="age"] button').textContent ?? '', /sorted ascending, sort 2/);
  assert.equal($(host, 'th[data-pg-col="age"]').getAttribute('aria-sort'), null);
  const city = $(host, 'th[data-pg-col="city"] button');
  const notCancelled = key(city, 'Enter', { shiftKey: true });
  assert.equal(notCancelled, false, 'Shift+Enter is handled and does not also click');
  assert.equal(table.toQuery(), 'sort=team,age,city');
  // a plain click on a column of a longer sort starts over with that column
  click($(host, 'th[data-pg-col="team"] button'));
  assert.equal(table.toQuery(), 'sort=team');
  click($(host, 'th[data-pg-col="team"] button'));
  assert.equal(table.toQuery(), 'sort=-team');
});

test('the sort button keeps the focus after the header is drawn again', () => {
  const { host, doc } = page();
  mount(host, peopleTable(), { caption: 'People' });
  $(host, 'th[data-pg-col="name"] button').focus();
  click($(host, 'th[data-pg-col="name"] button'));
  assert.equal(doc.activeElement, $(host, 'th[data-pg-col="name"] button'));
});

test('the search box is labelled, waits 250 ms, and Enter searches at once', () => {
  const timers = mock.timers;
  timers.enable({ apis: ['setTimeout'] });
  try {
    const { host, doc } = page();
    const table = peopleTable();
    mount(host, table, { caption: 'People' });
    const input = $(host, 'input[type="search"]') as HTMLInputElement;
    const label = doc.querySelector('label[for="' + input.id + '"]');
    assert.equal(label?.textContent, 'Search');
    input.value = 'ann';
    input.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event('input', { bubbles: true }));
    timers.tick(249);
    assert.equal(table.view().search, '');
    timers.tick(1);
    assert.equal(table.view().search, 'ann');
    input.value = 'budi';
    key(input, 'Enter');
    assert.equal(table.view().search, 'budi');
    assert.deepEqual(names(host), ['Budi Santoso']);
    assert.equal($(host, '.pg-status').textContent, '1–1 of 1');
  } finally {
    timers.reset();
  }
});

test('no match shows one empty row and says so in the status line', () => {
  const { host } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People' });
  table.setSearch('zzzz-nobody');
  assert.equal($(host, '.pg-empty td').textContent, 'No matching rows');
  assert.equal(($(host, '.pg-empty td') as HTMLTableCellElement).colSpan, host.querySelectorAll('thead th').length);
  assert.equal($(host, '.pg-status').textContent, 'No matching rows');
  assert.equal(($(host, 'thead input[type="checkbox"]') as HTMLInputElement).disabled, true);
});

test('row check boxes are labelled by the row, the page box shows mixed, and all matching can be picked', () => {
  const { host } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People' });
  const first = $(host, 'tbody tr[data-pg-id] input[type="checkbox"]') as HTMLInputElement;
  assert.equal(first.getAttribute('aria-label'), 'Select Élodie Martin');
  click(first); // a click toggles a check box, as in a browser
  const pageBox = $(host, 'thead input[type="checkbox"]') as HTMLInputElement;
  assert.equal(pageBox.indeterminate, true);
  assert.equal(pageBox.checked, false);
  assert.equal($(host, '.pg-status').textContent, '1–10 of 40 · 1 selected');
  assert.ok($(host, 'tbody tr[data-pg-id]').classList.contains('pg-selected'));
  click(pageBox);
  assert.equal(pageBox.checked, true);
  assert.equal(pageBox.indeterminate, false);
  const all = $(host, '[data-pg-key="select-all"]');
  assert.equal(all.textContent, 'Select all 40 matching rows');
  click(all);
  assert.equal(table.getSelection().allMatching, true);
  assert.match($(host, '.pg-selection').textContent ?? '', /All 40 matching rows are selected/);
  // the selection survives paging
  click($(host, '[data-pg-key="page-2"]'));
  assert.ok(Array.from(host.querySelectorAll('tbody input[type="checkbox"]')).every((b) => (b as HTMLInputElement).checked));
  click($(host, '[data-pg-key="clear-selection"]'));
  assert.equal(table.view().selection.count, 0);
  assert.equal(($(host, '.pg-selection') as HTMLElement).hidden, true);
});

test('the pager marks the current page, keeps the focus, and pages sizes come from the definition', () => {
  const { host, doc } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People' });
  assert.equal($(host, 'nav').getAttribute('aria-label'), 'Pages: People');
  assert.equal($(host, '[aria-current="page"]').textContent, '1');
  assert.equal($(host, '[data-pg-key="prev"]').getAttribute('aria-disabled'), 'true');
  const next = $(host, '[data-pg-key="next"]');
  next.focus();
  click(next);
  assert.equal(table.view().page, 2);
  assert.equal($(host, '[aria-current="page"]').textContent, '2');
  assert.equal(doc.activeElement?.getAttribute('data-pg-key'), 'next');
  assert.equal($(host, '.pg-status').textContent, '11–20 of 40');
  const size = $(host, 'select[data-pg-key="size"]') as HTMLSelectElement;
  assert.deepEqual(texts(size, 'option'), ['10', '20'], 'only sizes up to maxSize 25, plus the default 10');
  size.value = '20';
  size.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event('change'));
  assert.equal(table.view().perPage, 20);
  assert.equal(host.querySelectorAll('tbody tr[data-pg-id]').length, 20);
});

test('a page number that leaves the window hands the focus to the current page', () => {
  const { host, doc } = page();
  const many = Array.from({ length: 200 }, (_, i) => ({ ...people[0], id: i + 1, name: 'P' + (i + 1) }));
  const table = peopleTable(many);
  mount(host, table, { caption: 'People' });
  table.goToPage(5);
  const seven = $(host, '[data-pg-key="page-7"]');
  seven.focus();
  click(seven);
  // window around 7 is 1 … 5 6 7 8 9 … 20: page-7 is still there and focused
  assert.equal(doc.activeElement?.getAttribute('data-pg-key'), 'page-7');
  $(host, '[data-pg-key="page-20"]').focus();
  click($(host, '[data-pg-key="page-20"]'));
  assert.equal(doc.activeElement?.getAttribute('aria-current'), 'page');
});

test('the filter form is built from the definition and changes nothing until Apply', () => {
  const { host, doc } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'People', valueLabels: { status: { away: 'On leave' } } });
  const form = $(host, '.pg-filter-form') as HTMLFormElement;
  // in + allowed: check boxes in a fieldset; eq + allowed: a choice list; bool: Any, Yes, No; date: a date input
  assert.equal($(form, 'fieldset legend').textContent, 'Status');
  assert.deepEqual(texts(form, 'fieldset label'), ['active', 'On leave', 'left', 'new']);
  assert.deepEqual(texts($(form, 'select[name="team"]'), 'option'), ['Any', 'sales', 'support', 'ops', 'dev']);
  assert.deepEqual(texts($(form, 'select[name="remote"]'), 'option'), ['Any', 'Yes', 'No']);
  assert.equal(($(form, 'input[name="from"]') as HTMLInputElement).type, 'date');
  assert.equal(texts(form, 'label').includes('Joined from'), true);
  assert.equal(texts(form, 'label').includes('Age above'), true);

  ($(form, 'input[value="active"]') as HTMLInputElement).checked = true;
  ($(form, 'select[name="team"]') as HTMLSelectElement).value = 'sales';
  assert.equal(table.toQuery(), '', 'nothing changes before Apply');
  form.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event('submit', { cancelable: true }));
  assert.deepEqual(table.view().filters, { status: ['active'], team: 'sales' });
  assert.equal($(host, '.pg-filters summary').textContent, 'Filters (2)');

  // a wrong value is left out by the core and its field is marked
  ($(form, 'input[name="min_age"]') as HTMLInputElement).value = 'old';
  form.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event('submit', { cancelable: true }));
  assert.equal($(form, 'input[name="min_age"]').getAttribute('aria-invalid'), 'true');
  assert.equal(table.view().filters.min_age, undefined);

  // a typed in list is a comma list
  ($(form, 'input[name="min_age"]') as HTMLInputElement).value = '';
  ($(form, 'input[name="city"]') as HTMLInputElement).value = 'Jakarta, Bandung';
  form.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event('submit', { cancelable: true }));
  assert.deepEqual(table.view().filters.city, ['Jakarta', 'Bandung']);
  assert.equal($(form, 'input[name="min_age"]').getAttribute('aria-invalid'), null);

  form.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event('reset', { cancelable: true }));
  assert.deepEqual(table.view().filters, {});
  assert.equal($(host, '.pg-filters summary').textContent, 'Filters');
  assert.equal(($(form, 'input[value="active"]') as HTMLInputElement).checked, false);
});

test('the columns menu hides and moves columns, and never hides the last one', () => {
  const { host, doc } = page();
  const spec = defineTable({ v: 1, rowId: 'id', columns: [{ id: 'id', title: 'ID', kind: 'int' }, { id: 'name', title: 'Name', kind: 'text' }] });
  const table = createTable({ spec, source: localRows([{ id: 1, name: 'A' }]) });
  mount(host, table, { caption: 'Two' });
  const hideId = $(host, '[data-pg-key="show-id"]') as HTMLInputElement;
  click(hideId);
  assert.deepEqual(texts(host, 'thead th[data-pg-col]'), ['Name']);
  const hideName = $(host, '[data-pg-key="show-name"]') as HTMLInputElement;
  assert.equal(hideName.getAttribute('aria-disabled'), 'true');
  click(hideName);
  assert.deepEqual(texts(host, 'thead th[data-pg-col]'), ['Name']);
  click($(host, '[data-pg-key="show-id"]'));
  const down = $(host, '[data-pg-key="down-id"]');
  assert.equal(down.getAttribute('aria-label'), 'Move ID down');
  down.focus();
  click(down);
  assert.deepEqual(texts(host, 'thead th[data-pg-col]'), ['Name', 'ID']);
  assert.equal(doc.activeElement?.getAttribute('data-pg-key'), 'down-id', 'the focus follows the moved column');
  assert.equal($(host, '[data-pg-key="down-id"]').getAttribute('aria-disabled'), 'true');
});

test('cell text is set as text; render functions return a Node or text', () => {
  const { host } = page();
  const rows = [{ ...people[0], name: '<img src=x onerror=alert(1)>', note: 'plain' }];
  const table = peopleTable(rows);
  mount(host, table, {
    caption: 'People',
    render: {
      status: (cell) => {
        const b = host.ownerDocument.createElement('mark');
        b.textContent = cell.text.toUpperCase();
        return b;
      },
      note: (cell) => '<b>' + cell.text + '</b>',
    },
  });
  assert.equal(host.querySelector('tbody img'), null);
  assert.equal(names(host)[0], '<img src=x onerror=alert(1)>');
  assert.equal($(host, 'tbody mark').textContent, 'ACTIVE');
  assert.equal(host.querySelector('tbody b'), null);
  assert.ok(texts(host, 'tbody td').includes('<b>plain</b>'));
  // a bool shows Yes or No, a decimal its format
  assert.ok(texts(host, 'tbody td').includes('Yes'));
  assert.ok(texts(host, 'tbody td').includes('1,250,000.00'));
});

test('onRowActivate makes the label cell a button, and a row click does the same', () => {
  const { host } = page();
  const opened: string[] = [];
  mount(host, peopleTable(), { caption: 'People', onRowActivate: (r) => opened.push(r.id) });
  const open = $(host, 'tbody tr th button.pg-open');
  assert.equal(open.textContent, 'Élodie Martin');
  click(open);
  click($(host, 'tbody tr:nth-child(2) td:nth-child(4)'));
  // a click on the row's check box selects; it does not open
  click($(host, 'tbody tr:nth-child(3) input[type="checkbox"]'));
  assert.equal(opened.length, 2);
  assert.notEqual(opened[0], opened[1]);
});

test('server data: the table is busy while loading, keeps old rows, and a failed load offers Try again', async () => {
  const { host } = page();
  let fail = false;
  let answer!: (r: ServerResponse<Person>) => void;
  const load = (query: string) =>
    new Promise<ServerResponse<Person>>((resolve, reject) => {
      if (fail) return reject(new Error('down'));
      answer = resolve;
      void query;
    });
  const table = createTable<Person>({ spec: defineTable(peopleSpec), source: remoteRows({ load }) });
  mount(host, table, { caption: 'People' });
  assert.equal($(host, 'table').getAttribute('aria-busy'), 'true');
  assert.equal($(host, '.pg-status').textContent, 'Loading…');
  answer({ rows: people.slice(0, 10), total: 40, page: 1, perPage: 10 });
  await table.settled();
  assert.equal($(host, 'table').getAttribute('aria-busy'), 'false');
  assert.equal(host.querySelectorAll('tbody tr[data-pg-id]').length, 10);
  table.goToPage(2);
  assert.equal($(host, 'table').getAttribute('aria-busy'), 'true');
  assert.ok(host.classList.contains('pg-busy'));
  assert.equal(host.querySelectorAll('tbody tr[data-pg-id]').length, 10, 'old rows stay, dimmed');
  answer({ rows: people.slice(10, 20), total: 40, page: 2, perPage: 10 });
  await table.settled();
  fail = true;
  table.goToPage(3);
  await table.settled();
  assert.equal(table.view().status, 'error');
  const box = $(host, '.pg-error');
  assert.equal(box.hidden, false);
  assert.equal(box.getAttribute('role'), 'alert');
  fail = false;
  click($(box, 'button'));
  answer({ rows: people.slice(20, 30), total: 40, page: 3, perPage: 10 });
  await table.settled();
  assert.equal(box.hidden, true);
  assert.equal($(host, '.pg-status').textContent, '21–30 of 40');
});

test('syncUrl reads the address, pushes changes, replaces while typing, keeps other params, and Back restores', () => {
  const { host, win } = page('https://example.test/people?tab=2&sort=name&page=2');
  const table = peopleTable();
  const w = win as unknown as Window;
  const start = w.history.length;
  mount(host, table, { caption: 'People', syncUrl: true });
  assert.equal(table.toQuery(), 'sort=name&page=2');
  click($(host, 'th[data-pg-col="age"] button'));
  assert.equal(w.location.search, '?tab=2&sort=age');
  assert.equal(w.history.length, start + 1);
  table.setSearch('a');
  table.setSearch('an');
  assert.equal(w.location.search, '?tab=2&q=an&sort=age');
  assert.equal(w.history.length, start + 2, 'one entry for the search, replaced while typing');
  // Back: the browser sets the address and fires popstate
  w.history.replaceState(null, '', '/people?tab=2&sort=name&page=2');
  w.dispatchEvent(new (win as unknown as { PopStateEvent: typeof PopStateEvent }).PopStateEvent('popstate'));
  assert.equal(table.toQuery(), 'sort=name&page=2');
  assert.equal(w.location.search, '?tab=2&sort=name&page=2', 'popstate does not push again');
});

test('Indonesian texts and an own message', () => {
  const { host } = page();
  const table = peopleTable();
  mount(host, table, { caption: 'Orang', messages: 'id' });
  assert.equal($(host, '.pg-search label').textContent, 'Cari');
  assert.equal($(host, '.pg-status').textContent, '1–10 dari 40');
  assert.equal($(host, 'nav').getAttribute('aria-label'), 'Halaman: Orang');
  assert.ok(texts(host, 'tbody td').includes('Ya'));
  const other = page();
  mount(other.host, peopleTable(), { caption: 'People', messages: { search: 'Find' } });
  assert.equal($(other.host, '.pg-search label').textContent, 'Find');
  assert.equal($(other.host, '.pg-status').textContent, '1–10 of 40');
});

test('unstyled leaves out the pg class; classes add your own; selectable: false drops the check boxes', () => {
  const { host } = page();
  mount(host, peopleTable(), { caption: 'People', unstyled: true, selectable: false, classes: { table: 'table table-sm', button: 'btn' } });
  assert.equal(host.classList.contains('pg'), false);
  assert.equal($(host, 'table').className, 'pg-table table table-sm');
  assert.ok($(host, '[data-pg-key="next"]').classList.contains('btn'));
  assert.equal(host.querySelector('input[type="checkbox"][aria-label^="Select"]'), null);
});

test('destroy stops listening and empties the element', () => {
  const { host } = page();
  const table = peopleTable();
  const ui = mount(host, table, { caption: 'People' });
  ui.destroy();
  assert.equal(host.childNodes.length, 0);
  table.setSearch('ann');
  assert.equal(host.childNodes.length, 0);
});
