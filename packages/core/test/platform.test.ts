// SPDX-License-Identifier: MIT
// The core must run unchanged in browsers, Node 20+, Bun, Deno and Hermes: no platform globals, no enums or namespaces, .ts import
// endings, an SPDX header in each file.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const srcDir = join(import.meta.dirname, '..', 'src');
const files = readdirSync(srcDir).filter((f) => f.endsWith('.ts'));

function code(file: string): string {
  // comments out, so a word in a comment does not count
  return readFileSync(join(srcDir, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"])\/\/.*$/gm, '$1');
}

for (const file of files) {
  test(file + ' uses no platform global', () => {
    const text = code(file);
    for (const word of ['Buffer', 'process', 'window', 'document', 'globalThis', 'require']) {
      // a global use, not a property or field of the same name (view.window, window: [...])
      assert.ok(!new RegExp('(^|[^.\\w$])' + word + '\\b(?!\\??\\s*:)', 'm').test(text), file + ' uses ' + word);
    }
    assert.ok(!/from\s+['"](node:|fs|path)/.test(text), file + ' imports a Node module');
  });
  test(file + ' has no enum or namespace, and imports end in .ts', () => {
    const text = code(file);
    assert.ok(!/\benum\s+\w+/.test(text), 'enum');
    assert.ok(!/\bnamespace\s+\w+/.test(text), 'namespace');
    for (const m of text.matchAll(/from\s+'(\.[^']*)'/g)) assert.ok(m[1].endsWith('.ts'), file + ': ' + m[1]);
  });
  test(file + ' starts with the SPDX header', () => {
    assert.ok(readFileSync(join(srcDir, file), 'utf8').startsWith('// SPDX-License-Identifier: MIT\n'));
  });
}

test('the check above can fail', () => {
  const global = (text: string) => /(^|[^.\w$])window\b(?!\??\s*:)/m.test(text);
  assert.ok(global('const w = window.innerWidth;'));
  assert.ok(!global('view.window = x; const v = { window: [] };'));
});
