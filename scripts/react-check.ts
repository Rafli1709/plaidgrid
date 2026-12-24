// SPDX-License-Identifier: MIT
// The React package the way an app uses it: the packages are packed as npm would ship them, installed into a copy of
// examples/react next to React and Vite, type-checked and built by the app's own tools, and then used in real browsers. It runs
// the production build and a development build, where React's StrictMode mounts everything twice and React says what it dislikes;
// any warning fails the check.
//
//   npm run check:react     (BROWSERS=chromium,firefox,webkit by default; SHOTS=dir saves pictures)

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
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
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const windows = process.platform === 'win32';

let failures = 0;
type Check = (ok: unknown, what: string) => void;

/** Installs the packed packages into a copy of the example and builds it twice. */
function buildApp(): string {
  const app = mkdtempSync(join(tmpdir(), 'plaidgrid-react-'));
  cpSync(join(root, 'examples', 'react'), app, { recursive: true, filter: (f) => !/[\\/](node_modules|dist|vendor)$/.test(f) });
  pack(join(app, 'vendor'), ['core', 'dom', 'react']);
  const run = (args: string[], env: Record<string, string> = {}): void => void execFileSync('npm', args, { cwd: app, stdio: 'inherit', shell: windows, env: { ...process.env, ...env } });
  run(['install', '--no-audit', '--no-fund']);
  run(['run', 'build']);
  run(['exec', '--', 'vite', 'build', '--mode', 'development', '--outDir', 'dist-dev', '--minify', 'false'], { NODE_ENV: 'development' });
  return app;
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

function serve(dir: string): Promise<{ url: string; close: () => void }> {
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

async function axe(page: Page, check: Check, label: string): Promise<void> {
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

const until = (page: Page, fn: (arg: string) => unknown, arg = ''): Promise<boolean> => page.waitForFunction(fn, arg, { timeout: 5000 }).then(() => true, () => false);
const says = (page: Page, sel: string, words: string): Promise<boolean> =>
  page.waitForFunction(([s, w]) => document.querySelector(s!)?.textContent?.includes(w!), [sel, words], { timeout: 5000 }).then(() => true, () => false);

async function flow(browser: Browser, url: string, label: string): Promise<void> {
  // The runs go side by side, so each keeps its lines together.
  const lines = [label];
  const check: Check = (ok, what) => {
    if (!ok) failures++;
    lines.push((ok ? '  ok   ' : '  FAIL ') + what);
  };
  try {
    await use(browser, url, label, check);
  } catch (e) {
    check(false, 'the run stopped: ' + String(e));
  }
  console.log(lines.join('\n'));
}

async function use(browser: Browser, url: string, label: string, check: Check): Promise<void> {
  const page = await (await browser.newContext({ locale: 'en-US', timezoneId: 'Asia/Makassar', viewport: { width: 1000, height: 900 } })).newPage();
  const complaints: string[] = [];
  page.on('pageerror', (e) => complaints.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') complaints.push(m.text());
  });
  await page.goto(url);

  // Rows from React state.
  const first = '#in-page tbody tr[data-pg-id]';
  await page.waitForSelector(first);
  check((await page.locator('#in-page table').count()) === 1, 'the table is drawn once');
  check((await page.locator(first).count()) === 10, 'with ten rows');
  check((await page.textContent('#in-page caption')) === 'Orders (60)', 'and its caption');
  check((await page.locator('#in-page tbody .badge').count()) === 10, 'render draws React content in every cell of its column');
  await page.click('#in-page th[data-pg-col="no"] button');
  check((await page.locator('#in-page tbody th').first().textContent())?.startsWith('A-1001'), 'a header sorts');
  check((await page.locator('#in-page tbody .badge').count()) === 10, 'with React content in the new rows');
  check((await page.locator('#in-page tbody tr').first().locator('.badge').textContent()) === 'new', 'the first order is new');
  await page.click('#in-page input[aria-label="Select A-1002"]');
  await page.focus('#in-page input[type="search"]');
  await page.keyboard.type('A-100');
  check(await until(page, () => document.querySelectorAll('#in-page tbody tr[data-pg-id]').length === 9), 'the search box searches');
  await page.click('#in-page button:has-text("Pack A-1001")');
  check(await says(page, '#in-page tbody tr:first-child .badge', 'packed'), 'a button in a cell changes the state, and the table shows it');
  check((await page.inputValue('#in-page input[type="search"]')) === 'A-100' && (await page.isChecked('#in-page input[aria-label="Select A-1002"]')), 'with the search and the selection kept');
  check((await page.textContent('#in-page output')) === '', 'a button in a cell does not open the row');
  await page.click('#in-page .pg-open:has-text("A-1003")');
  check((await page.textContent('#in-page output')) === 'You opened A-1003', 'the row\'s own button does');
  await page.focus('#in-page input[type="search"]');
  await page.evaluate(() => (Array.from(document.querySelectorAll('#in-page button')).find((b) => b.textContent === 'Add an order') as HTMLElement).click());
  check(await says(page, '#in-page caption', 'Orders (61)'), 'a new caption is written in place');
  check(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.type === 'search'), 'without moving the focus');
  await page.evaluate(() => {
    const s = document.querySelector('#locale') as HTMLSelectElement;
    s.value = 'id';
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  check(await says(page, '#in-page label', 'Cari'), 'another language draws the table again');
  check((await page.inputValue('#in-page input[type="search"]')) === 'A-100' && (await page.locator(first).count()) === 9, 'with its state');
  check(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.type === 'search'), 'and the focus');
  check((await page.locator('#in-page table').count()) === 1, 'and nothing of the old one left');
  await page.selectOption('#locale', 'en');

  // Rows from a server.
  const remote = '#from-server tbody tr[data-pg-id]';
  await page.waitForSelector(remote);
  const asked = async (): Promise<number> => Number(await page.textContent('#from-server p output'));
  const before = await asked();
  await page.click('#from-server button[aria-label="Next page"]');
  check(await says(page, '#from-server .pg-status', '11–20 of 60'), 'the next page comes from the server: ' + (await page.textContent('#from-server .pg-status')));
  check((await asked()) === before + 1, 'with one question: ' + before + ' then ' + (await asked()));
  check((await page.locator('#from-server tbody .badge').count()) === 10, 'and React content in its cells');
  await page.locator('#from-server tbody input[type="checkbox"]').first().click();
  check(await says(page, '#from-server p button', 'Mark 1 as sent'), 'a button outside the table reads its selection');
  await page.click('#from-server p button');
  check(await until(page, () => document.querySelector('#from-server tbody tr .badge')?.textContent === 'sent' && document.querySelector('#from-server p button')?.textContent === 'Mark 0 as sent'), 'and a refresh shows what the server changed');

  // Your own markup.
  await page.fill('#own-markup input', 'ana');
  check(await until(page, () => document.querySelectorAll('#own-markup li').length === 4), 'own markup: a controlled search box works');
  await page.fill('#own-markup input', '');
  await page.click('#own-markup button:has-text("On")');
  check(await says(page, '#own-markup output', 'Page 2 of 5'), 'own markup: paging');

  await axe(page, check, label);
  if (shots) await page.screenshot({ path: join(shots, 'react-' + label.replace(/\W+/g, '-') + '.png'), fullPage: true });

  // Narrow: the same table as cards.
  await page.setViewportSize({ width: 390, height: 844 });
  check(await until(page, () => document.querySelector('#in-page [data-pg-layout]')?.getAttribute('data-pg-layout') === 'cards'), 'a phone gets cards');
  check(await until(page, () => document.querySelectorAll('#in-page .pg-cards li').length === 9 && document.querySelectorAll('#in-page .pg-cards .badge').length === 9), 'with React content in them');
  await page.waitForSelector('#from-server .pg-cards li');
  await page.click('#from-server .pg-more');
  const cards = await page.locator('#from-server .pg-cards li').count();
  check(await until(page, (n) => document.querySelectorAll('#from-server .pg-cards li').length > Number(n), String(cards)), 'Show more adds the next page');
  await page.emulateMedia({ colorScheme: 'dark' });
  await axe(page, check, label + ', cards, dark');
  if (shots) await page.screenshot({ path: join(shots, 'react-' + label.replace(/\W+/g, '-') + '-cards.png'), fullPage: true });
  check(complaints.length === 0, 'nothing in the console' + (complaints.length ? ':\n         ' + complaints.slice(0, 5).join('\n         ') : ''));
  await page.context().close();
}

const app = process.env.APP_DIR ?? buildApp();
const live = await serve(join(app, 'dist'));
const dev = await serve(join(app, 'dist-dev'));
try {
  await Promise.all(wanted.map(async (name) => {
    const type = engines[name];
    if (!type) throw new Error('unknown browser ' + name);
    const browser = await type.launch(name === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {});
    try {
      await Promise.all([flow(browser, dev.url, name + ', development build'), flow(browser, live.url, name + ', production build')]);
    } finally {
      await browser.close();
    }
  }));
} finally {
  live.close();
  dev.close();
  if (!process.env.APP_DIR) rmSync(app, { recursive: true, force: true });
}
console.log(failures ? failures + ' failed' : 'all passed');
process.exit(failures ? 1 : 0);
