// SPDX-License-Identifier: MIT
// What the example-app checks (react-check.ts, frameworks-check.ts) share: packing the packages into a copy of an example,
// installing it, serving a build, running a flow in each browser, and the accessibility scan.
//
//   BROWSERS=chromium,firefox,webkit by default; SHOTS=dir saves pictures

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import type { Browser, BrowserType, Page } from 'playwright';
import { pack } from './pack.ts';

const root = join(import.meta.dirname, '..');
const engines: Record<string, BrowserType> = { chromium, firefox, webkit };
const wanted = (process.env.BROWSERS ?? 'chromium,firefox,webkit').split(',').map((s) => s.trim()).filter(Boolean);
export const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const windows = process.platform === 'win32';

let failures = 0;
export type Check = (ok: unknown, what: string) => void;

/** A copy of examples/<name> with the packed packages installed, and a way to run npm in it. */
export function install(name: string, packages: string[]): { app: string; run: (args: string[], env?: Record<string, string>) => void } {
  const app = mkdtempSync(join(tmpdir(), 'plaidgrid-' + name + '-'));
  cpSync(join(root, 'examples', name), app, { recursive: true, filter: (f) => !/[\\/](node_modules|dist|vendor|\.angular)$/.test(f) });
  pack(join(app, 'vendor'), packages);
  const run = (args: string[], env: Record<string, string> = {}): void => void execFileSync('npm', args, { cwd: app, stdio: 'inherit', shell: windows, env: { ...process.env, ...env } });
  run(['install', '--no-audit', '--no-fund']);
  return { app, run };
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

export function serve(dir: string): Promise<{ url: string; close: () => void }> {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]!)).replace(/^(\.\.[/\\])+/, '');
    let file = join(dir, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(dir) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => {
      const a = server.address();
      done({ url: 'http://localhost:' + (typeof a === 'object' && a ? a.port : 0) + '/', close: () => void server.close() });
    });
  });
}

const axeSource = (): string | null => {
  try {
    return readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  } catch {
    if (process.env.CI) throw new Error('axe-core is needed');
    return null;
  }
};

export async function axe(page: Page, check: Check, label: string): Promise<void> {
  // Old rows are dimmed while new ones are on their way; axe looks at the page at rest.
  await page.waitForFunction(() => document.querySelector('.pg-busy') === null);
  const source = axeSource();
  if (!source) return console.log('skipped: axe-core is not installed (' + label + ')');
  await page.evaluate(source);
  const found = await page.evaluate(async () => {
    const a = (globalThis as unknown as { axe: { run: (ctx: unknown, opts: unknown) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const r = await a.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
    return r.violations.map((v) => v.id + ' at ' + v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', '));
  });
  check(found.length === 0, 'axe finds nothing: ' + label + (found.length ? '\n         ' + found.join('\n         ') : ''));
}

export const until = (page: Page, fn: (arg: string) => unknown, arg = ''): Promise<boolean> => page.waitForFunction(fn, arg, { timeout: 5000 }).then(() => true, () => false);
export const says = (page: Page, sel: string, words: string): Promise<boolean> =>
  page.waitForFunction(([s, w]) => document.querySelector(s!)?.textContent?.includes(w!), [sel, words], { timeout: 5000 }).then(() => true, () => false);

/** Runs use() in every wanted browser against each of the served builds. */
export async function inBrowsers(builds: { label: string; url: string }[], use: (page: Page, check: Check, label: string) => Promise<void>): Promise<void> {
  async function flow(browser: Browser, url: string, label: string): Promise<void> {
    // The runs go side by side, so each keeps its lines together.
    const lines = [label];
    const check: Check = (ok, what) => {
      if (!ok) failures++;
      lines.push((ok ? '  ok   ' : '  FAIL ') + what);
    };
    try {
      const page = await (await browser.newContext({ locale: 'en-US', timezoneId: 'Asia/Makassar', viewport: { width: 1000, height: 900 } })).newPage();
      const complaints: string[] = [];
      page.on('pageerror', (e) => complaints.push(String(e)));
      page.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning') complaints.push(m.text());
      });
      await page.goto(url);
      await use(page, check, label);
      check(complaints.length === 0, 'nothing in the console' + (complaints.length ? ':\n         ' + complaints.slice(0, 5).join('\n         ') : ''));
      await page.context().close();
    } catch (e) {
      check(false, 'the run stopped: ' + String(e));
    }
    console.log(lines.join('\n'));
  }
  await Promise.all(
    wanted.map(async (name) => {
      const type = engines[name];
      if (!type) throw new Error('unknown browser ' + name);
      const browser = await type.launch(name === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {});
      try {
        await Promise.all(builds.map((b) => flow(browser, b.url, name + ', ' + b.label)));
      } finally {
        await browser.close();
      }
    }),
  );
}

/** Says how it went, and ends the process. */
export function finish(): never {
  console.log(failures ? failures + ' failed' : 'all passed');
  process.exit(failures ? 1 : 0);
}
