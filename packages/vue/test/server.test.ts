// SPDX-License-Identifier: MIT
// <PlaidTable> and usePlaidTable() on a server: nothing is asked of load, and the composable's markup is drawn in full.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSSRApp, defineComponent, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { PlaidTable, usePlaidTable } from '@plaidgrid/vue';
import type { TableSpec } from '@plaidgrid/core';

const spec: TableSpec = { v: 1, rowId: 'id', columns: [{ id: 'id', title: 'Id', kind: 'int' }, { id: 'name', title: 'Name', kind: 'text' }] };
const rows = [{ id: 1, name: 'Ana' }, { id: 2, name: 'Budi' }];

test('a server render asks nothing, draws an empty box for the table and full markup from the composable', async () => {
  let asked = 0;
  const load = async () => {
    asked++;
    return { rows: [], total: 0, page: 1, perPage: 20 };
  };
  const List = defineComponent({
    setup() {
      const { view } = usePlaidTable<{ id: number; name: string }>({ spec, rows });
      return () => h('ul', view.value.rows.map((r) => h('li', r.row.name)));
    },
  });
  const html = await renderToString(
    createSSRApp({ render: () => [h(PlaidTable, { spec, load, caption: 'People', class: 'mine' }), h(PlaidTable, { spec, rows, caption: 'Rows' }), h(List)] }),
  );
  assert.equal(asked, 0);
  assert.match(html, /<div class="mine"><\/div>/);
  assert.ok(!html.includes('<table'), html);
  assert.match(html, /<ul><li>Ana<\/li><li>Budi<\/li><\/ul>/);
});
