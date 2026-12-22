// SPDX-License-Identifier: MIT
// Size budget of the core: its source with the types stripped, comments removed, gzipped, must stay under 15 kB.
// This is an upper bound of what a bundler ships (it also minifies); the real bundle check comes with the release work.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { gzipSync } from 'node:zlib';

const BUDGET = 15 * 1024;
const dir = join(import.meta.dirname, '..', 'packages', 'core', 'src');
let js = '';
for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts')).sort()) {
  const code = stripTypeScriptTypes(readFileSync(join(dir, file), 'utf8'));
  js += code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/^\s*$/gm, '')
    .replace(/^\s+/gm, '');
}
const size = gzipSync(js, { level: 9 }).length;
console.log('core: ' + (size / 1024).toFixed(1) + ' kB gzipped, budget ' + BUDGET / 1024 + ' kB');
if (size > BUDGET) process.exit(1);
