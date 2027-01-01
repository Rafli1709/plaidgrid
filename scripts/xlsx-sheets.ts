// SPDX-License-Identifier: MIT
// The sheets that the web core makes of the 40 invented rows, kept in spec/xlsx: the Kotlin core must make the same cells of them.
// node --conditions=source scripts/xlsx-sheets.ts writes them; with --check (npm run sheets) it fails when a kept one is out of date.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createTable, localRows } from '@plaidgrid/core';
import { exportXlsx } from '@plaidgrid/core/xlsx';
import { unzip } from '../packages/core/test/unzip.ts';

const spec = new URL('../spec/', import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, spec), 'utf8'));
const old: string[] = [];
for (const [name, definition] of [['people', 'tables/people.table.json'], ['formats', 'xlsx/formats.table.json']]) {
  const table = createTable({ spec: read(definition), source: localRows(read('data/people.json')), locale: 'en-US' });
  const sheet = unzip(await exportXlsx(table, { rows: 'matching' }))['xl/worksheets/sheet1.xml'];
  // The column widths are left out, because they follow how each platform writes a date. A row has a line of its own, for a diff that can be read.
  const text = sheet.replace(/<cols>.*?<\/cols>/, '').replaceAll('<row ', '\n<row ') + '\n';
  const file = new URL('xlsx/' + name + '.sheet.xml', spec);
  if (!process.argv.includes('--check')) writeFileSync(file, text);
  else if (!existsSync(file) || readFileSync(file, 'utf8') !== text) old.push('spec/xlsx/' + name + '.sheet.xml');
}
if (old.length > 0) {
  console.error('Not what the web core writes now: ' + old.join(', ') + '. Run node --conditions=source scripts/xlsx-sheets.ts, and make the Kotlin core follow (packages/kotlin/core, Xlsx.kt).');
  process.exit(1);
}
console.log('spec/xlsx: the kept sheets are what the web core writes');
