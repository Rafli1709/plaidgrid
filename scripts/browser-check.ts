// SPDX-License-Identifier: MIT
// The web table in real browsers: keyboard use, focus, ARIA, the address and Back, loading and errors, and an axe-core check of
// the demo page in light and dark, with menus open, in Indonesian and in its error state.
//
//   npx playwright install chromium firefox webkit   (once)
//   npm run browser                                   (BROWSERS=chromium,firefox,webkit by default; SHOTS=dir saves pictures)
//
// CHROMIUM_PATH runs a Chromium you already have instead of Playwright's own.

import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import type { Browser, BrowserType, Page } from 'playwright';
import { buildDemo, serveDemo } from './demo.ts';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const engines: Record<string, BrowserType> = { chromium, firefox, webkit };
const wanted = (process.env.BROWSERS ?? 'chromium,firefox,webkit').split(',').map((s) => s.trim()).filter(Boolean);
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

let failures = 0;
function check(ok: unknown, what: string): void {
  if (ok) console.log('  ok   ' + what);
  else {
    failures++;
    console.log('  FAIL ' + what);
  }
}

/** Checks the page, or only the part `within` names (an open menu, which covers the rows under it on purpose). */
async function axe(page: Page, label: string, within?: string): Promise<void> {
  await page.evaluate(axeSource);
  const result = await page.evaluate(async (scope) => {
    const a = (globalThis as unknown as { axe: { run: (ctx: unknown, opts: unknown) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const r = await a.run(scope ? { include: [scope] } : document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
    return r.violations.map((v) => v.id + ' at ' + v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', '));
  }, within ?? null);
  check(result.length === 0, 'axe finds nothing: ' + label + (result.length ? '\n         ' + result.join('\n         ') : ''));
}

/** Presses Tab until the focus is on the element with this data-pg-key, as a keyboard user would. */
async function tabTo(page: Page, key: string, max = 60): Promise<boolean> {
  for (let i = 0; i < max; i++) {
    if ((await page.evaluate(() => document.activeElement?.getAttribute('data-pg-key'))) === key) return true;
    await page.keyboard.press('Tab');
  }
  return false;
}

const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-pg-key') ?? document.activeElement?.tagName ?? '');
const status = (page: Page) => page.textContent('#invoices .pg-status');
const firstCells = (page: Page) => page.$$eval('#invoices tbody tr[data-pg-id] th', (cells) => cells.map((c) => (c.textContent ?? '').trim()));

async function run(name: string, browser: Browser, url: string): Promise<void> {
  console.log(name + ' ' + browser.version());
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, colorScheme: 'light' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('#invoices tbody tr[data-pg-id]');
  check((await status(page)) === '1–20 of 133', 'the status line reads 1–20 of 133');
  check(await page.$eval('#invoices .pg-error', (e) => getComputedStyle(e).display === 'none'), 'the error box is hidden');
  check((await page.getAttribute('#invoices th[data-pg-col="issued"]', 'aria-sort')) === 'descending', 'the default sort is marked on its header');
  await axe(page, 'first view, light');
  if (shots) await page.screenshot({ path: join(shots, name + '-light.png'), fullPage: true });

  // search: type, wait for the 250 ms pause
  await page.focus('#invoices input[type="search"]');
  await page.keyboard.type('kopi');
  await page.waitForFunction(() => document.querySelector('#invoices .pg-status')?.textContent !== '1–20 of 133');
  const clients = await page.$$eval('#invoices tbody tr[data-pg-id] td:nth-of-type(2)', (c) => c.map((x) => x.textContent));
  check(clients.length > 0 && clients.every((c) => c === 'Kopi Pagi Nusantara'), 'search finds only the matching client (' + clients.length + ' rows)');
  check(page.url().includes('q=kopi'), 'the search is in the address');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#invoices .pg-status')?.textContent === '1–20 of 133');

  // sort by keyboard
  check(await tabTo(page, 'sort-no'), 'Tab reaches the Invoice sort button');
  await page.keyboard.press('Enter');
  check((await page.getAttribute('#invoices th[data-pg-col="no"]', 'aria-sort')) === 'ascending', 'Enter sorts ascending');
  check((await focused(page)) === 'sort-no', 'the focus stays on the sort button');
  check((await firstCells(page))[0] === 'INV-2026-0001', 'the first row is INV-2026-0001');
  await page.keyboard.press('Enter');
  check((await page.getAttribute('#invoices th[data-pg-col="no"]', 'aria-sort')) === 'descending', 'Enter again sorts descending');
  check(await tabTo(page, 'sort-client'), 'Tab reaches the Client sort button');
  await page.keyboard.press('Shift+Enter');
  check(page.url().includes('sort=-no%2Cclient') || page.url().includes('sort=-no,client'), 'Shift+Enter adds a second sort column');
  const secondLabel = await page.textContent('#invoices th[data-pg-col="client"] .pg-sr');
  check(secondLabel === ', sorted ascending, sort 2', 'the second sort column says its place to a screen reader');

  // selection by keyboard
  const firstId = await page.getAttribute('#invoices tbody tr[data-pg-id]', 'data-pg-id');
  check(await tabTo(page, 'select-' + firstId), 'Tab reaches the first row check box');
  await page.keyboard.press('Space');
  check((await status(page))?.endsWith('1 selected'), 'Space selects the row and the status line says so');
  check(await page.$eval('#invoices thead input[type="checkbox"]', (b) => (b as HTMLInputElement).indeterminate), 'the page check box shows the mixed state');

  // pager by keyboard, then Back
  check(await tabTo(page, 'next'), 'Tab reaches Next page');
  await page.keyboard.press('Enter');
  check((await page.textContent('#invoices [aria-current="page"]')) === '2', 'Enter goes to page 2');
  check((await focused(page)) === 'next', 'the focus stays on Next page');
  check((await status(page))?.startsWith('21–40 of 133'), 'the status line reads 21–40');
  await page.goBack();
  await page.waitForFunction(() => document.querySelector('#invoices [aria-current="page"]')?.textContent === '1');
  check(true, 'Back returns to page 1');

  // filters by keyboard
  await page.focus('#invoices .pg-filters summary');
  await page.keyboard.press('Enter');
  check(await page.$eval('#invoices .pg-filters', (d) => (d as HTMLDetailsElement).open), 'Enter opens the filter form');
  check(await tabTo(page, 'filter-status-late'), 'Tab reaches the Late check box');
  await page.keyboard.press('Space');
  await axe(page, 'filter form open', '#invoices .pg-filters');
  if (shots) await page.screenshot({ path: join(shots, name + '-filters.png') });
  await page.click('#invoices .pg-filter-form button[type="submit"]');
  const statuses = await page.$$eval('#invoices tbody tr[data-pg-id] td:nth-of-type(3)', (c) => c.map((x) => x.textContent));
  check(statuses.length > 0 && statuses.every((s) => s === 'Late'), 'Apply keeps only late invoices (' + statuses.length + ')');
  check((await page.textContent('#invoices .pg-filters summary')) === 'Filters (1)', 'the summary counts one filter');

  // columns
  await page.click('#invoices .pg-columns summary');
  await page.click('#invoices [data-pg-key="show-note"]');
  check((await page.$('#invoices th[data-pg-col="note"]')) !== null, 'the columns menu shows the hidden Note column');
  await axe(page, 'columns menu open', '#invoices .pg-columns');
  await page.click('#invoices .pg-columns summary');
  await page.click('#invoices .pg-filters summary');

  // sticky header inside the scroll box
  const stuck = await page.evaluate(() => {
    const box = document.querySelector('#invoices .pg-scroll') as HTMLElement;
    box.scrollTop = 300;
    const th = document.querySelector('#invoices thead th') as HTMLElement;
    const top = Math.abs(th.getBoundingClientRect().top - box.getBoundingClientRect().top) < 3;
    box.scrollTop = 0;
    return top;
  });
  check(stuck, 'the header stays at the top while the rows scroll');

  // dark
  await page.emulateMedia({ colorScheme: 'dark' });
  await axe(page, 'dark');
  if (shots) await page.screenshot({ path: join(shots, name + '-dark.png'), fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' });

  // Indonesian
  await page.selectOption('#lang', 'id');
  check((await page.textContent('#invoices .pg-search label')) === 'Cari', 'Indonesian texts');
  check(/dari 133|dari \d+/.test((await status(page)) ?? ''), 'the status line in Indonesian: ' + (await status(page)));
  await axe(page, 'Indonesian');
  if (shots) await page.screenshot({ path: join(shots, name + '-id.png'), fullPage: true });
  await page.selectOption('#lang', 'en');

  // the stand-in server: busy, then rows; a failed load and Try again
  await page.goto(url);
  await page.check('input[name="data"][value="server"]');
  check((await page.getAttribute('#invoices table', 'aria-busy')) === 'true', 'the table is busy while the server answers');
  await page.waitForFunction(() => document.querySelector('#invoices table')?.getAttribute('aria-busy') === 'false');
  check((await status(page)) === '1–20 of 133', 'server rows arrive');
  await page.check('#fail');
  await page.click('#invoices [data-pg-key="next"]');
  await page.waitForSelector('#invoices .pg-error:not([hidden])');
  check(true, 'a failed load shows the message');
  await axe(page, 'error state');
  await page.click('#invoices .pg-error button');
  await page.waitForSelector('#invoices .pg-error', { state: 'hidden' });
  await page.waitForFunction(() => document.querySelector('#invoices table')?.getAttribute('aria-busy') === 'false');
  check((await status(page))?.startsWith('21–40'), 'Try again loads page 2');

  // the real server: the Node adapter (@plaidgrid/server) at /api/invoices, on SQLite
  await page.goto(url);
  await page.check('input[name="data"][value="api"]');
  await page.waitForFunction(() => document.querySelector('#invoices table')?.getAttribute('aria-busy') === 'false');
  check((await status(page)) === '1–20 of 133', 'the Node adapter answers');
  await page.click('#invoices [data-pg-key="next"]');
  await page.waitForFunction(() => document.querySelector('#invoices table')?.getAttribute('aria-busy') === 'false');
  check((await status(page))?.startsWith('21–40'), 'the Node adapter gives page 2');
  await axe(page, 'real server');

  check(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join('; ') : ''));
  await context.close();
}

const out = buildDemo();
void out;
const served = await serveDemo(0);
try {
  for (const name of wanted) {
    const engine = engines[name];
    if (!engine) throw new Error('unknown browser ' + name);
    const browser = await engine.launch(name === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try {
      await run(name, browser, served.url);
    } finally {
      await browser.close();
    }
  }
} finally {
  await served.close();
}
console.log(failures === 0 ? 'all browser checks pass' : failures + ' browser checks failed');
if (failures) process.exit(1);
