// SPDX-License-Identifier: MIT
// Builds the npm packages: packages/{core,dom,server,react}/dist with JavaScript and type files, by tsc and nothing else. The repo
// itself runs the TypeScript sources (the "source" export condition); what npm ships is dist, because Node does not strip
// types inside node_modules and browsers cannot run .ts. Run with `npm run build`; `npm pack` and `npm publish` run it too.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const local = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
const tsc = existsSync(local) ? local : 'tsc'; // else a tsc on the PATH

// core first: dom and server compile against core's built type files.
for (const name of ['core', 'dom', 'server', 'react']) {
  const dir = join(root, 'packages', name);
  rmSync(join(dir, 'dist'), { recursive: true, force: true });
  execFileSync(tsc, ['-p', join(dir, 'tsconfig.build.json')], { stdio: 'inherit', shell: process.platform === 'win32' });
  // tsc rewrites ".ts" imports in the JavaScript but not in the type files; point those at the built files too.
  for (const file of readdirSync(join(dir, 'dist')).filter((f) => f.endsWith('.d.ts'))) {
    const path = join(dir, 'dist', file);
    const text = readFileSync(path, 'utf8');
    const fixed = text.replace(/(from\s+|import\s*\(\s*)(['"])(\.{1,2}\/[^'"]+)\.ts\2/g, (_whole, lead: string, quote: string, spec: string) => lead + quote + spec + '.js' + quote);
    if (fixed !== text) writeFileSync(path, fixed);
  }
  console.log('built packages/' + name + '/dist');
}
