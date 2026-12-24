// SPDX-License-Identifier: MIT
// <plaid-table> in Angular: templates in the cells, new rows, editing, events, settings, server rows and destroying.

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { $, click, complaints, core, names, page, people, settle, spec } from './helpers.ts';
import type { Row } from './helpers.ts';
import type { PlaidTable as PlaidTableType } from '../src/index.ts';

const { PlaidTable, PlaidCell } = await import('../src/index.ts');
const { signal, ViewChild } = core;
const imports = [PlaidTable, PlaidCell];

afterEach(() => {
  assert.deepEqual(complaints.splice(0), [], 'Angular has nothing to say');
});

test('draws the table; cell templates follow the page\'s signals; destroying leaves nothing', async () => {
  const p = await page(
    `<plaid-table [spec]="spec" [rows]="rows" caption="People" class="mine">
      <ng-template plaidCell="name" let-row="row"><strong>{{ row.name }}{{ mark() }}</strong></ng-template>
    </plaid-table>`,
    imports,
    class {
      spec = spec;
      rows = people();
      mark = signal('!');
    },
  );
  assert.equal($(p.host, 'caption').textContent, 'People');
  assert.ok(p.host.querySelector('plaid-table.mine .pg-table'));
  assert.equal($(p.host, 'plaid-table').style.display, 'block');
  assert.deepEqual(names(p.host), ['Ana!', 'Budi!', 'Citra!']);
  p.app.mark.set('?');
  await settle();
  assert.deepEqual(names(p.host), ['Ana?', 'Budi?', 'Citra?']);
  await click($(p.host, '[data-pg-key="page-2"]'));
  assert.deepEqual(names(p.host), ['Dewi?']);
  await p.close();
  assert.equal(document.querySelector('table'), null);
});

test('new rows show with the page and sort kept; templates can come and go', async () => {
  const p = await page(
    `<plaid-table [spec]="spec" [rows]="rows()" caption="People">
      @if (bold()) {
        <ng-template plaidCell="name" let-row><b>{{ row.name }}</b></ng-template>
      }
    </plaid-table>`,
    imports,
    class {
      spec = spec;
      rows = signal(people());
      bold = signal(false);
    },
  );
  await click($(p.host, 'th[data-pg-col="name"] button'));
  p.app.rows.set([...people(), { id: 5, name: 'Bea', team: 'red' }]);
  await settle();
  assert.deepEqual(names(p.host), ['Ana', 'Bea', 'Budi']);
  assert.equal($(p.host, 'th[data-pg-col="name"]').getAttribute('aria-sort'), 'ascending');
  assert.equal(p.host.querySelector('tbody b'), null);
  p.app.bold.set(true);
  await settle();
  assert.equal(p.host.querySelectorAll('tbody b').length, 3);
  p.app.bold.set(false);
  await settle();
  assert.equal(p.host.querySelector('tbody b'), null);
  assert.deepEqual(names(p.host), ['Ana', 'Bea', 'Budi']);
  await p.close();
});

test('editing with save and (edit); rows open only with (rowActivate); canEdit follows a signal', async () => {
  const events: string[] = [];
  const p = await page(
    `<plaid-table [spec]="spec" [rows]="rows" caption="People" [canEdit]="canEdit" [save]="save" (edit)="edited($event.id)" (rowActivate)="opened($event.id)"></plaid-table>`,
    imports,
    class {
      spec = spec;
      rows = people();
      admin = signal(false);
      canEdit = () => this.admin();
      save = (c: { changes: object }) => void events.push('save ' + JSON.stringify(c.changes));
      edited = (id: string) => events.push('edit ' + id);
      opened = (id: string) => events.push('open ' + id);
    },
  );
  assert.equal(p.host.querySelectorAll('.pg-edit').length, 0);
  p.app.admin.set(true);
  await settle();
  assert.equal(p.host.querySelectorAll('.pg-edit').length, 3);
  await click($(p.host, '[data-pg-key="edit:name:1"]'));
  const input = $(p.host, '[data-pg-key="editor-input"]');
  input.value = 'Anna';
  input.closest('form')!.dispatchEvent(new window.Event('submit', { cancelable: true }));
  await settle();
  assert.deepEqual(events, ['save {"name":"Anna"}', 'edit 1']);
  await click($(p.host, 'tr[data-pg-id="2"] .pg-open'));
  assert.equal(events.at(-1), 'open 2');
  await p.close();

  const plain = await page(`<plaid-table [spec]="spec" [rows]="rows" caption="People"></plaid-table>`, imports, class {
    spec = spec;
    rows = people();
  });
  assert.equal(plain.host.querySelector('.pg-open'), null);
  await plain.close();
});

test('a setting draws the table again with its state; a new locale makes a new table that keeps it', async () => {
  class Fields {
    spec = spec;
    rows = people();
    messages = signal<'en' | 'id'>('en');
    locale = signal('en-US');
    caption = signal('People');
    child!: PlaidTableType<Row>;
  }
  ViewChild('t')(Fields.prototype, 'child');
  const p = await page(`<plaid-table #t [spec]="spec" [rows]="rows" [caption]="caption()" [messages]="messages()" [locale]="locale()" selectable></plaid-table>`, imports, Fields);
  await click($(p.host, 'th[data-pg-col="team"] button'));
  await click($(p.host, '[data-pg-key="select-2"]'));
  const first = p.app.child.getTable();
  p.app.messages.set('id');
  p.app.caption.set('Orang');
  await settle();
  assert.equal($(p.host, 'label[for]').textContent, 'Cari');
  assert.equal($(p.host, 'caption').textContent, 'Orang');
  assert.equal(p.app.child.getTable(), first);
  p.app.locale.set('id-ID');
  await settle();
  assert.notEqual(p.app.child.getTable(), first);
  assert.equal(p.app.child.getTable().toQuery(), 'sort=team');
  assert.equal(p.app.child.getTable().isSelected(2), true);
  assert.equal(p.app.child.getLayout(), 'table');
  await p.close();
});

test('rows from a server, asked once the table is on the page', async () => {
  const asked: string[] = [];
  const p = await page(`<plaid-table [spec]="spec" [load]="load" caption="People"></plaid-table>`, imports, class {
    spec = spec;
    load = async (query: string) => {
      asked.push(query);
      return { rows: people().slice(0, 3), total: 4, page: 1, perPage: 3 };
    };
  });
  await settle();
  assert.deepEqual(asked, ['']);
  assert.deepEqual(names(p.host), ['Ana', 'Budi', 'Citra']);
  await click($(p.host, '[data-pg-key="page-2"]'));
  assert.deepEqual(asked, ['', 'page=2']);
  await p.close();
});

test('a table of your own', async () => {
  const { createTable, localRows } = await import('@plaidgrid/core');
  const own = createTable<Row>({ spec, source: localRows(people()) });
  const p = await page(`<plaid-table [table]="table" caption="People"></plaid-table>`, imports, class {
    table = own;
  });
  own.setSearch('d');
  await settle();
  assert.deepEqual(names(p.host), ['Budi', 'Dewi']);
  await p.close();
  assert.equal(own.view().total, 2, 'a table of your own is not destroyed');
});
