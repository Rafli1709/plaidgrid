// SPDX-License-Identifier: MIT
// Builds the npm packages: packages/*/dist with JavaScript and type files, by tsc, and the Angular package by Angular's own
// compiler. The repo itself runs the TypeScript sources (the "source" export condition); what npm ships is dist, because Node
// does not strip types inside node_modules and browsers cannot run .ts. Run with `npm run build`; `npm pack` and
// `npm publish` run it too.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
function tool(name: string): string {
  const local = join(root, 'node_modules', '.bin', process.platform === 'win32' ? name + '.cmd' : name);
  return existsSync(local) ? local : name; // else one on the PATH
}

// core first: the others compile against core's built type files, and the frameworks against the web table's.
for (const name of ['core', 'dom', 'server', 'react', 'vue', 'svelte', 'angular']) {
  const dir = join(root, 'packages', name);
  rmSync(join(dir, 'dist'), { recursive: true, force: true });
  // ngc writes Angular's "partial" declarations, which the app's own Angular (21 or newer) finishes
  execFileSync(tool(name === 'angular' ? 'ngc' : 'tsc'), ['-p', join(dir, 'tsconfig.build.json')], { stdio: 'inherit', shell: process.platform === 'win32' });
  // a .svelte file is compiled by the app that uses it, so it ships as it is
  for (const file of name === 'svelte' ? readdirSync(join(dir, 'src')).filter((f) => f.endsWith('.svelte')) : []) copyFileSync(join(dir, 'src', file), join(dir, 'dist', file));
  // tsc rewrites ".ts" imports in the JavaScript but not in the type files; point those at the built files too.
  for (const file of readdirSync(join(dir, 'dist')).filter((f) => f.endsWith('.d.ts'))) {
    const path = join(dir, 'dist', file);
    const text = readFileSync(path, 'utf8');
    const fixed = text.replace(/(from\s+|import\s*\(\s*)(['"])(\.{1,2}\/[^'"]+)\.ts\2/g, (_whole, lead: string, quote: string, spec: string) => lead + quote + spec + '.js' + quote);
    if (fixed !== text) writeFileSync(path, fixed);
  }
  console.log('built packages/' + name + '/dist');
}
