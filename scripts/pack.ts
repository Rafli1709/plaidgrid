// SPDX-License-Identifier: MIT
// Makes the packages as npm would ship them, as .tgz files, to try in an app what npm does not have yet:
//
//   npm run pack:app -- ../my-app        into ../my-app/vendor: the @plaidgrid packages the app's package.json asks for,
//                                        or else core, dom and react
//   npm run pack:app -- ../my-app server with the Node server package too
//
// It prints the npm install line for the app and changes nothing there but the vendor folder.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = join(import.meta.dirname, '..');
const windows = process.platform === 'win32';

/** Builds and packs the named packages into dir; gives the file names. */
export function pack(dir: string, names: readonly string[]): string[] {
  execFileSync(process.execPath, [join(root, 'scripts', 'build.ts')], { stdio: 'inherit' });
  mkdirSync(dir, { recursive: true });
  return names.map((name) => {
    const from = join(root, 'packages', name);
    const { version } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8')) as { version: string };
    const file = 'plaidgrid-' + name + '-' + version + '.tgz';
    // dist is fresh, so the package's own prepack has nothing to add.
    execFileSync('npm', ['pack', '--ignore-scripts', '--silent', '--pack-destination', windows ? '"' + dir + '"' : dir], { cwd: from, stdio: ['ignore', 'ignore', 'inherit'], shell: windows });
    if (!existsSync(join(dir, file))) throw new Error('npm pack did not write ' + file);
    return file;
  });
}

/** The @plaidgrid packages an app's package.json asks for. */
function asked(app: string): string[] {
  const file = join(app, 'package.json');
  if (!existsSync(file)) return [];
  const { dependencies = {} } = JSON.parse(readFileSync(file, 'utf8')) as { dependencies?: Record<string, string> };
  return Object.keys(dependencies)
    .filter((name) => name.startsWith('@plaidgrid/'))
    .map((name) => name.slice('@plaidgrid/'.length));
}

if (import.meta.main) {
  const [app = join(root, 'packed'), ...more] = process.argv.slice(2);
  const own = app === join(root, 'packed');
  const dir = resolve(app, own ? '.' : 'vendor');
  const wanted = own ? [] : asked(resolve(app));
  const files = pack(dir, [...new Set([...(wanted.length > 0 ? wanted : ['core', 'dom', 'react']), ...more])]);
  console.log('\nIn the app, with the files kept in its repository:\n\n  npm install ' + files.map((f) => './vendor/' + f).join(' ') + '\n');
}
