// SPDX-License-Identifier: MIT
// Size budgets: each package's source with the types stripped and comments removed, gzipped. The core must stay under 15 kB;
// the web table under 25 kB with its CSS; the React package under 4 kB on top of both. This is an upper bound of what a bundler ships, since a bundler also minifies.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { gzipSync } from 'node:zlib';

const packages = join(import.meta.dirname, '..', 'packages');

function squeeze(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/^\s*$/gm, '')
    .replace(/^\s+/gm, '');
}

function source(name: string): string {
  const dir = join(packages, name, 'src');
  let js = '';
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts')).sort()) js += squeeze(stripTypeScriptTypes(readFileSync(join(dir, file), 'utf8')));
  return js;
}

let failed = false;
function check(label: string, text: string, budgetKb: number): void {
  const size = gzipSync(text, { level: 9 }).length;
  console.log(label + ': ' + (size / 1024).toFixed(1) + ' kB gzipped, budget ' + budgetKb + ' kB');
  if (size > budgetKb * 1024) failed = true;
}

check('core', source('core'), 15);
check('dom (with its CSS)', source('dom') + squeeze(readFileSync(join(packages, 'dom', 'plaidgrid.css'), 'utf8')), 25);
check('react', source('react'), 4);
if (failed) process.exit(1);
