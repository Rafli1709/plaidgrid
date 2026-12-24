// SPDX-License-Identifier: MIT
// <PlaidTable> and the store on a server: nothing is asked of load, and the component draws an empty box.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile } from 'svelte/compiler';
import type { TableSpec } from '@plaidgrid/core';

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith('.svelte')) return nextLoad(url, context);
    const filename = fileURLToPath(url);
    const { js } = compile(readFileSync(filename, 'utf8'), { filename, generate: 'server' });
    return { format: 'module', source: js.code, shortCircuit: true };
  },
});

const spec: TableSpec = { v: 1, rowId: 'id', columns: [{ id: 'id', title: 'Id', kind: 'int' }] };

test('a server render asks nothing and draws an empty box; the store gives the rows', async () => {
  const { render } = await import('svelte/server');
  const { PlaidTable, createPlaidTable } = await import('@plaidgrid/svelte');
  let asked = 0;
  const load = async () => {
    asked++;
    return { rows: [], total: 0, page: 1, perPage: 20 };
  };
  for (const props of [{ spec, load, caption: 'Ids', class: 'mine' }, { spec, rows: [{ id: 1 }], caption: 'Ids', class: 'mine' }]) {
    const { body } = render(PlaidTable, { props });
    assert.match(body, /<div class="mine"><\/div>/);
    assert.ok(!body.includes('<table'), body);
  }
  assert.equal(asked, 0);
  let total = 0;
  createPlaidTable<{ id: number }>({ spec, rows: [{ id: 1 }, { id: 2 }] }).subscribe((view) => (total = view.total))();
  assert.equal(total, 2);
});
