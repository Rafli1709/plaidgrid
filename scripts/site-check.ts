// SPDX-License-Identifier: MIT
// Checks the built docs site: every link and file it points at inside the site exists, and every #anchor names an element on
// the page it goes to. Links to other sites are not followed.
//
//   node scripts/site-check.ts _site

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const site = process.argv[2];
if (!site || !existsSync(join(site, 'index.html'))) {
  console.error('site check: give the folder of the built site, with its index.html');
  process.exit(1);
}
const base = /^baseurl:\s*(\S*)/m.exec(readFileSync(join(import.meta.dirname, '..', 'docs', '_config.yml'), 'utf8'))?.[1] ?? '';

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pages(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : []));
}

const ids = new Map<string, Set<string>>();
function idsOf(file: string): Set<string> {
  let found = ids.get(file);
  if (!found) {
    found = new Set(Array.from(readFileSync(file, 'utf8').matchAll(/\s(?:id|name)="([^"]*)"/g), (m) => m[1]));
    ids.set(file, found);
  }
  return found;
}

let checked = 0;
const broken: string[] = [];
const all = pages(site);
for (const file of all) {
  const from = relative(site, file).split(sep).join('/');
  // code samples show links that are not part of the site
  const html = readFileSync(file, 'utf8').replace(/<pre[\s>][\s\S]*?<\/pre>/g, '').replace(/<script[^>]*>[\s\S]*?<\/script[^>]*>/gi, (s) => s.slice(0, s.indexOf('>') + 1));
  for (const [, , value] of html.matchAll(/\s(href|src)="([^"]*)"/g)) {
    const link = value.replace(/&amp;/g, '&');
    if (link === '' || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) continue;
    checked++;
    const url = new URL(link, 'http://site' + base + '/' + from);
    if (!url.pathname.startsWith(base + '/')) {
      broken.push(from + ': ' + link + ' (outside the site)');
      continue;
    }
    let target = join(site, decodeURIComponent(url.pathname.slice(base.length + 1)));
    if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
    if (!existsSync(target)) broken.push(from + ': ' + link + ' (no such file)');
    else if (url.hash.length > 1 && target.endsWith('.html') && !idsOf(target).has(decodeURIComponent(url.hash.slice(1)))) broken.push(from + ': ' + link + ' (no such anchor)');
  }
}

for (const line of broken) console.error('site check: ' + line);
console.log('site check: ' + all.length + ' pages, ' + checked + ' links, ' + broken.length + ' broken');
process.exit(broken.length ? 1 : 0);
