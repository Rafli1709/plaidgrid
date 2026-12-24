// SPDX-License-Identifier: MIT
// On a server there is no document: <PlaidTable> is an empty box there, markup of one's own is complete, and no rows are asked
// for. The source rules of the package are checked here too, as this file needs no window.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { PlaidTable, usePlaidTable } from '@plaidgrid/react';
import type { TableSpec } from '@plaidgrid/core';

const spec: TableSpec = { v: 1, rowId: 'id', columns: [{ id: 'id', title: 'Id', kind: 'int' }] };

test('a server draws an empty box, and markup of your own in full', () => {
  assert.equal(typeof document, 'undefined');
  assert.equal(renderToString(h(PlaidTable<{ id: number }>, { spec, rows: [{ id: 1 }], caption: 'Ids', className: 'mine' })), '<div class="mine"></div>');
  function Mine() {
    const { view } = usePlaidTable({ spec, rows: [{ id: 7 }] });
    return h('p', null, view.rows.map((r) => r.id).join());
  }
  assert.equal(renderToString(h(Mine)), '<p>7</p>');
});

test('a server never asks for rows while it renders', async () => {
  let asked = 0;
  function Mine() {
    return h('p', null, usePlaidTable({ spec, load: async () => { asked++; return { rows: [], total: 0, page: 1, perPage: 20 }; } }).view.status);
  }
  assert.equal(renderToString(h(Mine)), '<p>loading</p>');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(asked, 0);
});

const src = join(import.meta.dirname, '..', 'src');
for (const file of readdirSync(src)) {
  test(file + ' keeps the source rules', () => {
    const text = readFileSync(join(src, file), 'utf8');
    assert.ok(text.startsWith('// SPDX-License-Identifier: MIT\n'));
    for (const word of ['innerHTML', 'findDOMNode', 'eval(']) assert.ok(!text.replace(/'dangerouslySetInnerHTML'/, '').includes(word), word);
    for (const m of text.matchAll(/from\s+'(\.[^']*)'/g)) assert.ok(m[1].endsWith('.ts'), m[1]);
  });
}

test('the package marks itself as client code, and brings no React of its own', () => {
  assert.match(readFileSync(join(src, 'index.ts'), 'utf8'), /^'use client';$/m);
  const pkg = JSON.parse(readFileSync(join(src, '..', 'package.json'), 'utf8')) as Record<string, Record<string, string>>;
  assert.deepEqual(Object.keys(pkg.dependencies), ['@plaidgrid/core', '@plaidgrid/dom']);
  assert.deepEqual(Object.keys(pkg.peerDependencies), ['react', 'react-dom']);
});
