// SPDX-License-Identifier: MIT
// Makes the packages as npm would ship them, as .tgz files, to try in an app what npm does not have yet:
//
//   npm run pack:app -- ../my-app        core, dom and react into ../my-app/vendor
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

if (import.meta.main) {
  const [app = join(root, 'packed'), ...more] = process.argv.slice(2);
  const dir = resolve(app, app === join(root, 'packed') ? '.' : 'vendor');
  const files = pack(dir, ['core', 'dom', 'react', ...more]);
  console.log('\nIn the app, with the files kept in its repository:\n\n  npm install ' + files.map((f) => './vendor/' + f).join(' ') + '\n');
}
