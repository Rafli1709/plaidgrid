// SPDX-License-Identifier: MIT
// Size budgets: each import's source with the types stripped and comments removed, gzipped. The core must stay under 17 kB
// and its Excel writer, a separate import, under 4 kB; the web table under 25 kB with its CSS, and <plaid-grid> under 3 kB on
// top; each framework package under 4 kB on top of both. This is an upper bound of what a bundler ships, since a bundler also
// minifies.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { gzipSync } from 'node:zlib';
import ts from 'typescript';

const packages = join(import.meta.dirname, '..', 'packages');

function squeeze(code: string): string {
  let text = code.replace(/\/\*[\s\S]*?\*\//g, '');
  // again until nothing changes: taking one comment out can leave another
  for (let before = ''; before !== text; ) {
    before = text;
    text = text.replace(/<!--[\s\S]*?-->/g, '');
  }
  return text
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/^\s*$/gm, '')
    .replace(/^\s+/gm, '');
}

/** The JavaScript of one source file. Node's type stripping does not take Angular's decorators; TypeScript does. */
function script(file: string): string {
  const code = readFileSync(file, 'utf8');
  if (file.endsWith('.svelte')) return code;
  if (!/^@[A-Z]/m.test(code)) return stripTypeScriptTypes(code);
  return ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, experimentalDecorators: true, useDefineForClassFields: false } }).outputText;
}

function source(name: string, wanted: (file: string) => boolean = () => true): string {
  const dir = join(packages, name, 'src');
  let js = '';
  for (const file of readdirSync(dir).filter((f) => (f.endsWith('.ts') || f.endsWith('.svelte')) && wanted(f)).sort()) js += squeeze(script(join(dir, file)));
  return js;
}

let failed = false;
function check(label: string, text: string, budgetKb: number): void {
  const size = gzipSync(text, { level: 9 }).length;
  console.log(label + ': ' + (size / 1024).toFixed(1) + ' kB gzipped, budget ' + budgetKb + ' kB');
  if (size > budgetKb * 1024) failed = true;
}

check('core', source('core', (f) => f !== 'xlsx.ts'), 17);
check('core/xlsx (a separate import)', source('core', (f) => f === 'xlsx.ts'), 4);
check('dom (with its CSS)', source('dom', (f) => f !== 'element.ts') + squeeze(readFileSync(join(packages, 'dom', 'plaidgrid.css'), 'utf8')), 25);
check('dom/element (a separate import)', source('dom', (f) => f === 'element.ts'), 3);
check('react', source('react'), 4);
check('vue', source('vue'), 4);
check('svelte', source('svelte'), 4);
check('angular', source('angular'), 4);
if (failed) process.exit(1);
