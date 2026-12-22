// SPDX-License-Identifier: MIT
// The web table's source rules: no way to write HTML from a string, an SPDX header in each file, .ts import endings, and the
// document reached through the element it was given (so it works in frames, tests and server renderers).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const srcDir = join(import.meta.dirname, '..', 'src');
const files = readdirSync(srcDir).filter((f) => f.endsWith('.ts'));

function code(file: string): string {
  return readFileSync(join(srcDir, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"])\/\/.*$/gm, '$1');
}

for (const file of files) {
  test(file + ' never writes HTML from a string', () => {
    const text = code(file);
    for (const word of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'createContextualFragment', 'DOMParser', 'eval', 'new Function']) {
      assert.ok(!text.includes(word), file + ' uses ' + word);
    }
  });
  test(file + ' uses no global document or window, no enum or namespace, and imports end in .ts', () => {
    const text = code(file);
    for (const word of ['document', 'window']) assert.ok(!new RegExp('(^|[^.\\w$])' + word + '\\b(?!\\??\\s*:)', 'm').test(text), file + ' uses ' + word);
    assert.ok(!/\benum\s|\bnamespace\s/.test(text), file + ' has an enum or namespace');
    for (const m of text.matchAll(/from\s+'(\.[^']*)'/g)) assert.ok(m[1].endsWith('.ts'), file + ' imports ' + m[1]);
  });
  test(file + ' starts with the SPDX header', () => {
    assert.ok(readFileSync(join(srcDir, file), 'utf8').startsWith('// SPDX-License-Identifier: MIT\n'));
  });
}

test('plaidgrid.css starts with the SPDX header and styles only under .pg', () => {
  const css = readFileSync(join(import.meta.dirname, '..', 'plaidgrid.css'), 'utf8');
  assert.ok(css.startsWith('/* SPDX-License-Identifier: MIT */'));
  const selectors = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@media[^{]*\{/g, '')
    .split('}')
    .map((block) => block.split('{')[0].trim())
    .filter((s) => s !== '' && !s.startsWith('@'));
  for (const list of selectors) for (const one of list.split(',')) assert.ok(one.trim().startsWith('.pg'), 'not under .pg: ' + one.trim());
});
