// SPDX-License-Identifier: MIT
// <PlaidTable> and usePlaidTable() in Vue: slots in the cells, reactive rows, editing, events, settings and unmounting.

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { $, Vue, click, complaints, names, page, people, settle, spec } from './helpers.ts';
import type { Row } from './helpers.ts';
import type { PlaidTableHandle } from '@plaidgrid/vue';

const { PlaidTable, usePlaidTable } = await import('@plaidgrid/vue');
const { defineComponent, h, reactive, ref } = Vue;

afterEach(() => {
  assert.deepEqual(complaints.splice(0), [], 'Vue has nothing to say');
});

test('draws the table; cell slots follow the parent\'s state; unmounting leaves nothing', async () => {
  const mark = ref('!');
  const rows = people();
  const p = page(
    defineComponent({
      setup: () => () =>
        h(PlaidTable<Row>, { spec, rows, caption: 'People', class: 'mine' }, { 'cell-name': ({ row }: { row: Row }) => h('strong', null, row.name + mark.value) }),
    }),
  );
  await settle();
  assert.equal($(p.host, 'caption').textContent, 'People');
  assert.equal($(p.host, 'div.mine').firstElementChild?.tagName, 'DIV');
  assert.deepEqual(names(p.host), ['Ana!', 'Budi!', 'Citra!']);
  mark.value = '?';
  await settle();
  assert.deepEqual(names(p.host), ['Ana?', 'Budi?', 'Citra?']);
  await click($(p.host, '[data-pg-key="page-2"]'));
  assert.deepEqual(names(p.host), ['Dewi?']);
  p.close();
  assert.equal(document.querySelector('table'), null);
});

test('reactive rows: a changed value and an added row show, with the page and sort kept', async () => {
  const list = reactive(people());
  const p = page(defineComponent({ setup: () => () => h(PlaidTable<Row>, { spec, rows: list, caption: 'People' }) }));
  await click($(p.host, 'th[data-pg-col="name"] button'));
  list[1].name = 'Zed';
  await settle();
  assert.deepEqual(names(p.host), ['Ana', 'Citra', 'Dewi']);
  list.push({ id: 5, name: 'Bea', team: 'red' });
  await settle();
  assert.deepEqual(names(p.host), ['Ana', 'Bea', 'Citra']);
  assert.equal($(p.host, 'th[data-pg-col="name"]').getAttribute('aria-sort'), 'ascending');
  p.close();
});

test('editing: save and @edit; rows open only with @row-activate; canEdit follows reactive state', async () => {
  const admin = ref(false);
  const events: string[] = [];
  const p = page(
    defineComponent({
      setup: () => () =>
        h(PlaidTable<Row>, {
          spec,
          rows: people(),
          caption: 'People',
          canEdit: () => admin.value,
          save: (c) => void events.push('save ' + JSON.stringify(c.changes)),
          onEdit: (c) => events.push('edit ' + c.id),
          onRowActivate: (r) => events.push('open ' + r.id),
        }),
    }),
  );
  await settle();
  assert.equal(p.host.querySelectorAll('.pg-edit').length, 0);
  admin.value = true;
  await settle();
  assert.equal(p.host.querySelectorAll('.pg-edit').length, 3);
  await click($(p.host, '[data-pg-key="edit:name:1"]'));
  const input = $(p.host, '[data-pg-key="editor-input"]');
  input.value = 'Anna';
  input.closest('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
  assert.deepEqual(events, ['save {"name":"Anna"}', 'edit 1']);
  await click($(p.host, 'tr[data-pg-id="2"] .pg-open'));
  assert.equal(events.at(-1), 'open 2');
  p.close();

  const plain = page(defineComponent({ setup: () => () => h(PlaidTable<Row>, { spec, rows: people(), caption: 'People' }) }));
  await settle();
  assert.equal(plain.host.querySelector('.pg-open'), null);
  plain.close();
});

test('a setting draws the table again with its state; a new locale makes a new table that keeps it', async () => {
  const messages = ref<'en' | 'id'>('en');
  const locale = ref('en-US');
  const handle = ref<PlaidTableHandle<Row>>();
  const p = page(defineComponent({ setup: () => () => h(PlaidTable<Row>, { ref: handle, spec, rows: people(), caption: 'People', messages: messages.value, locale: locale.value }) }));
  await click($(p.host, 'th[data-pg-col="team"] button'));
  await click($(p.host, '[data-pg-key="select-2"]'));
  const first = handle.value!.table;
  messages.value = 'id';
  await settle();
  assert.equal($(p.host, 'label[for]').textContent, 'Cari');
  assert.equal(handle.value!.table, first);
  assert.equal(handle.value!.table.toQuery(), 'sort=team');
  locale.value = 'id-ID';
  await settle();
  assert.notEqual(handle.value!.table, first);
  assert.equal(handle.value!.table.toQuery(), 'sort=team');
  assert.equal(handle.value!.table.isSelected(2), true);
  assert.equal(handle.value!.layout(), 'table');
  p.close();
});

test('rows from a server are asked for once the component is on the page', async () => {
  const asked: string[] = [];
  const p = page(
    defineComponent({
      setup: () => () =>
        h(PlaidTable<Row>, {
          spec,
          caption: 'People',
          load: async (query: string) => {
            asked.push(query);
            return { rows: people().slice(0, 3), total: 4, page: 1, perPage: 3 };
          },
        }),
    }),
  );
  await settle();
  await settle();
  assert.deepEqual(asked, ['']); // the first view, asked once
  assert.deepEqual(names(p.host), ['Ana', 'Budi', 'Citra']);
  await click($(p.host, '[data-pg-key="page-2"]'));
  assert.deepEqual(asked, ['', 'page=2']);
  p.close();
});

test('markup of your own: usePlaidTable gives the view as state', async () => {
  const list = ref(people());
  let search!: (text: string) => void;
  const p = page(
    defineComponent({
      setup() {
        const { table, view } = usePlaidTable<Row>({ spec, rows: list });
        search = (text) => table.setSearch(text);
        return () => h('ul', view.value.rows.map((r) => h('li', { key: r.id }, r.row.name)));
      },
    }),
  );
  const items = () => Array.from(p.host.querySelectorAll('li')).map((li) => li.textContent);
  assert.deepEqual(items(), ['Ana', 'Budi', 'Citra']);
  search('d');
  await settle();
  assert.deepEqual(items(), ['Budi', 'Dewi']);
  list.value = [...list.value, { id: 9, name: 'Dodi', team: 'red' }];
  await settle();
  assert.deepEqual(items(), ['Budi', 'Dewi', 'Dodi']);
  list.value[1].name = 'Buda';
  await settle();
  assert.deepEqual(items(), ['Buda', 'Dewi', 'Dodi']);
  p.close();
});
