// SPDX-License-Identifier: MIT
// Checks what npm would ship: builds dist, then uses the packages the way an installed project does, with no "source"
// condition. Node must import the built JavaScript, and tsc must accept the built type files from a project with default
// settings. Each package's file list must hold dist, its README and its LICENSE.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';

const root = join(import.meta.dirname, '..');
execFileSync(process.execPath, [join(root, 'scripts', 'build.ts')], { stdio: 'inherit' });

let failed = false;
function fail(message: string): void {
  console.error('dist check: ' + message);
  failed = true;
}

// 1. Node, without the source condition, loads dist and finds the public exports.
// The Svelte package is left to step 1b: Node cannot load a .svelte file. Angular's "partial" declarations are finished by
// the app's build; loading Angular's compiler first does the same here.
const probe = [
  "import * as core from '@plaidgrid/core';",
  "import * as xlsx from '@plaidgrid/core/xlsx';",
  "import * as dom from '@plaidgrid/dom';",
  "import * as element from '@plaidgrid/dom/element';",
  "import * as server from '@plaidgrid/server';",
  "import * as react from '@plaidgrid/react';",
  "import * as vue from '@plaidgrid/vue';",
  "await import('@angular/compiler');",
  "const angular = await import('@plaidgrid/angular');",
  "const want = { core: ['defineTable', 'createTable', 'localRows', 'remoteRows', 'readQuery', 'writeQuery', 'readEdit', 'checkEdit'], xlsx: ['exportXlsx', 'XLSX_TYPE'], dom: ['mount', 'enhance', 'en', 'id'], element: ['definePlaidGrid'], server: ['readQuery', 'sqlPieces', 'respond', 'pagination', 'enhanceAttributes', 'readEdit', 'updateSql'], react: ['PlaidTable', 'usePlaidTable', 'useTableView'], vue: ['PlaidTable', 'usePlaidTable'], angular: ['PlaidTable', 'PlaidCell'] };",
  'const got = { core, xlsx, dom, element, server, react, vue, angular };',
  "for (const [name, list] of Object.entries(want)) for (const fn of list) if (got[name][fn] === undefined) throw new Error(name + '.' + fn + ' is missing');",
  "if (!import.meta.resolve('@plaidgrid/core').includes('/dist/')) throw new Error('@plaidgrid/core resolved outside dist');",
].join('\n');
try {
  execFileSync(process.execPath, ['--input-type=module', '-e', probe], { cwd: root, stdio: 'inherit' });
} catch {
  fail('Node could not use the built packages');
}

// 1b. The shipped .svelte file compiles with nothing to warn about.
const svelteDist = join(root, 'packages', 'svelte', 'dist');
for (const file of readdirSync(svelteDist).filter((f) => f.endsWith('.svelte'))) {
  const { warnings } = compile(readFileSync(join(svelteDist, file), 'utf8'), { filename: join(svelteDist, file), generate: 'client' });
  if (warnings.length > 0) fail(file + ': ' + warnings.map((w) => w.message).join('; '));
}
if (!existsSync(join(svelteDist, 'PlaidTable.svelte'))) fail('svelte has no dist/PlaidTable.svelte');

// 2. tsc, as a project with default NodeNext settings and full library checks, accepts the type files.
const work = mkdtempSync(join(tmpdir(), 'plaidgrid-dist-'));
try {
  writeFileSync(
    join(work, 'use.ts'),
    [
      "import { defineTable, createTable, localRows } from '@plaidgrid/core';",
      "import { mount } from '@plaidgrid/dom';",
      "import { readQuery, sqlPieces } from '@plaidgrid/server';",
      "import { createElement } from 'react';",
      "import { PlaidTable, usePlaidTable } from '@plaidgrid/react';",
      "const spec = defineTable({ v: 1, rowId: 'id', columns: [{ id: 'id', title: 'Id', kind: 'int' }] });",
      'const table = createTable({ spec, source: localRows([{ id: 1 }]) });',
      'export const n: number = table.view().total;',
      "export const sql: string = sqlPieces(spec, readQuery(spec, ''), { dialect: 'sqlite' }).orderBy;",
      'export const m: typeof mount = mount;',
      "export const el = createElement(PlaidTable<{ id: number }>, { table, caption: 'Ids', render: { id: (_cell, row) => row.id + 1 } });",
      'export const useIds = (): number[] => usePlaidTable({ spec, rows: [{ id: 1 }] }).view.rows.map((r) => r.row.id);',
      "import { exportXlsx } from '@plaidgrid/core/xlsx';",
      "import { definePlaidGrid } from '@plaidgrid/dom/element';",
      "export const xlsx: Promise<Uint8Array> = exportXlsx(table, { rows: 'matching' });",
      'export const define: typeof definePlaidGrid = definePlaidGrid;',
      "import { h } from 'vue';",
      "import { PlaidTable as VueTable, usePlaidTable as useVueTable } from '@plaidgrid/vue';",
      "export const vueEl = h(VueTable<{ id: number }>, { spec, rows: [{ id: 1 }], caption: 'Ids' });",
      'export const vueIds = (): number[] => useVueTable<{ id: number }>({ spec, rows: [{ id: 1 }] }).view.value.rows.map((r) => r.row.id);',
      "import { createPlaidTable, plaidTable, PlaidTable as SvelteTable } from '@plaidgrid/svelte';",
      'export const svelte = [SvelteTable, plaidTable, createPlaidTable<{ id: number }>({ spec, rows: [{ id: 1 }] }).table.view().total];',
      "import { PlaidCell, PlaidTable as AngularTable } from '@plaidgrid/angular';",
      'export const angular = (t: AngularTable<{ id: number }>, c: PlaidCell): [number, string] => [t.getTable().view().total, c.plaidCell];',
    ].join('\n'),
  );
  writeFileSync(
    join(work, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { target: 'ES2020', lib: ['ES2020', 'DOM'], module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, noEmit: true, skipLibCheck: false, types: [] },
      files: ['use.ts'],
    }),
  );
  // the project finds the packages through the repo's node_modules, the same links an install makes
  writeFileSync(join(work, 'package.json'), '{"type":"module"}');
  execFileSync(process.platform === 'win32' ? 'cmd' : 'ln', process.platform === 'win32' ? ['/c', 'mklink', '/J', join(work, 'node_modules'), join(root, 'node_modules')] : ['-s', join(root, 'node_modules'), join(work, 'node_modules')]);
  const local = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  execFileSync(existsSync(local) ? local : 'tsc', ['-p', join(work, 'tsconfig.json')], { stdio: 'inherit', shell: process.platform === 'win32' });
} catch {
  fail('tsc did not accept the built type files');
} finally {
  rmSync(work, { recursive: true, force: true });
}

// 3. Each package ships its built files, README and LICENSE.
for (const name of ['core', 'dom', 'server', 'react', 'vue', 'svelte', 'angular']) {
  const dir = join(root, 'packages', name);
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { files: string[]; version: string };
  for (const want of ['dist', 'README.md', 'LICENSE']) {
    if (!pkg.files.includes(want)) fail(name + ' does not list ' + want + ' in files');
    if (!existsSync(join(dir, want))) fail(name + ' has no ' + want);
  }
  if (!existsSync(join(dir, 'dist', 'index.js')) || !existsSync(join(dir, 'dist', 'index.d.ts'))) fail(name + ' has no dist/index.js and dist/index.d.ts');
}

if (failed) process.exit(1);
console.log('dist check: the built packages load in Node and type-check as installed');
