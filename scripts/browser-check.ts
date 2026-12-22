// SPDX-License-Identifier: MIT
// The web table in real browsers: keyboard use, focus, ARIA, the address and Back, loading and errors, and an axe-core check of
// the demo page in light and dark, with menus open, in Indonesian and in its error state. A second run opens the page at phone
// size with touch: the cards, 44 px tap targets, Show more, the sort and filter sheets, the real server, and turning the
// phone sideways back into the table.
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
    // iframes: false, as the phone frame's page is checked on its own in the phone run
    const r = await a.run(scope ? { include: [scope] } : document, { iframes: false, runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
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

  // the phone frame beside (or under) the wide table shows the same page as cards
  await page.goto(url);
  const frame = page.frameLocator('#phone-frame');
  await frame.locator('#invoices li[data-pg-id]').first().waitFor();
  check((await frame.locator('#invoices').getAttribute('data-pg-layout')) === 'cards', 'the phone frame shows cards');
  check((await page.getAttribute('#invoices', 'data-pg-layout')) === 'table', 'the wide page shows the table');
  if (shots) await page.screenshot({ path: join(shots, name + '-with-phone-frame.png'), fullPage: true });

  check(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join('; ') : ''));
  await context.close();
}

const cardCount = (page: Page) => page.$$eval('#invoices ul.pg-cards > li', (l) => l.length);

/** Every visible tap target under #invoices, and the open sheet, that is smaller than 44 by 44 px. A check box counts by the
 *  label around it, which is what a finger hits. */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const scope = Array.from(document.querySelectorAll('#invoices'));
    for (const root of scope) {
      for (const el of Array.from(root.querySelectorAll('button, summary, select, input, a[href]')) as HTMLElement[]) {
        if (el.closest('[hidden]') || el.closest('dialog:not([open])') || el.getClientRects().length === 0) continue;
        const target = el instanceof HTMLInputElement && el.type === 'checkbox' ? (el.closest('label') as HTMLElement | null) ?? el : el;
        const r = target.getBoundingClientRect();
        if (r.width < 43.5 || r.height < 43.5) out.push((el.getAttribute('data-pg-key') ?? el.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      }
    }
    return out;
  });
}

async function phone(name: string, browser: Browser, url: string): Promise<void> {
  console.log(name + ' at phone size');
  // Firefox has no mobile emulation in Playwright; it still gets the phone's size and touch
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: name !== 'firefox', colorScheme: 'light' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('#invoices li[data-pg-id]');
  check((await page.getAttribute('#invoices', 'data-pg-layout')) === 'cards', 'a phone gets cards');
  check(await page.$eval('#invoices .pg-scroll', (e) => (e as HTMLElement).offsetParent === null), 'the wide table is hidden');
  check((await status(page)) === '20 of 133', 'the status line reads 20 of 133');
  check((await cardCount(page)) === 20, 'twenty cards');
  const first = await page.textContent('#invoices li[data-pg-id] .pg-card-title');
  check(/^INV-2026-\d{4}$/.test((first ?? '').trim()), 'a card is headed by its invoice number: ' + first);
  const small = await smallTargets(page);
  check(small.length === 0, 'every tap target is at least 44 by 44 px' + (small.length ? ': ' + small.slice(0, 6).join(', ') : ''));
  await axe(page, 'cards, light');
  if (shots) await page.screenshot({ path: join(shots, name + '-phone.png') });

  // Show more by touch: twenty more cards, and the first new one takes the focus
  await page.tap('#invoices [data-pg-key="show-more"]');
  await page.waitForFunction(() => document.querySelectorAll('#invoices ul.pg-cards > li').length === 40);
  check((await status(page)) === '40 of 133', 'Show more: 40 of 133');
  check(await page.evaluate(() => document.activeElement === document.querySelectorAll('#invoices ul.pg-cards > li > article')[20]), 'card 21 has the focus');
  // the keyboard goes on from there: Tab reaches its heading button, Enter opens it
  await page.keyboard.press('Tab');
  const opener = await focused(page);
  check(opener.startsWith('open-'), 'Tab reaches the card heading button (' + opener + ')');
  await page.keyboard.press('Enter');
  check(((await page.textContent('#said')) ?? '').endsWith(opener.slice(5)), 'Enter opens the card');

  // the More disclosure and the card check box, by touch
  await page.tap('#invoices li[data-pg-id] details summary');
  check(await page.isVisible('#invoices li[data-pg-id] details dt:text("Issued")'), 'More shows the priority 3 fields');
  await page.tap('#invoices li[data-pg-id] .pg-card-select');
  check((await status(page))?.endsWith('1 selected'), 'a tap on the check box selects the card');

  // the sort sheet
  await page.tap('#invoices [data-pg-key="sort-sheet"]');
  await page.waitForSelector('#invoices dialog[open] [data-pg-key="sort-column"]');
  await axe(page, 'sort sheet open', '#invoices dialog[open]');
  if (shots) await page.screenshot({ path: join(shots, name + '-phone-sort.png') });
  await page.selectOption('#invoices [data-pg-key="sort-column"]', 'client');
  await page.selectOption('#invoices [data-pg-key="sort-order"]', 'asc');
  await page.tap('#invoices [data-pg-key="sort-apply"]');
  await page.waitForSelector('#invoices dialog[open]', { state: 'detached' }).catch(() => undefined);
  check(!(await page.$('#invoices dialog[open]')), 'Apply closes the sort sheet');
  check((await focused(page)) === 'sort-sheet', 'the focus goes back to Sort');
  check(page.url().includes('sort=client'), 'the sort is in the address');
  check((await status(page))?.startsWith('20 of 133'), 'sorting starts the cards again from the first page');
  const firstClient = await page.textContent('#invoices li[data-pg-id] dd');
  check((firstClient ?? '').trim() === 'Apotek Sehat Selalu', 'the first card has the first client: ' + firstClient);

  // the filter sheet: Late only; Escape closes it without a change
  await page.tap('#invoices [data-pg-key="filter-sheet"]');
  await page.waitForSelector('#invoices dialog[open] .pg-filter-form');
  await axe(page, 'filter sheet open', '#invoices dialog[open]');
  if (shots) await page.screenshot({ path: join(shots, name + '-phone-filters.png') });
  await page.tap('#invoices dialog[open] [data-pg-key="filter-status-late"]');
  await page.tap('#invoices dialog[open] button[type="submit"]');
  await page.waitForFunction(() => document.querySelector('#invoices [data-pg-key="filter-sheet"]')?.textContent === 'Filters (1)');
  const badges = await page.$$eval('#invoices li[data-pg-id] .badge', (b) => b.map((x) => x.textContent));
  check(badges.length > 0 && badges.every((b) => b === 'Late'), 'Apply keeps only late invoices (' + badges.length + ')');
  await page.tap('#invoices [data-pg-key="filter-sheet"]');
  await page.waitForSelector('#invoices dialog[open] .pg-filter-form');
  await page.keyboard.press('Escape');
  check(!(await page.$('#invoices dialog[open]')), 'Escape closes the filter sheet');
  check((await focused(page)) === 'filter-sheet', 'the focus goes back to Filters');

  // dark and Indonesian
  await page.emulateMedia({ colorScheme: 'dark' });
  await axe(page, 'cards, dark');
  if (shots) await page.screenshot({ path: join(shots, name + '-phone-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.selectOption('#lang', 'id');
  check(((await page.textContent('#invoices [data-pg-key="show-more"]')) ?? '').trim() === 'Tampilkan lagi' || (await page.$('#invoices [data-pg-key="show-more"][hidden]')) !== null, 'Indonesian texts on the cards');
  await axe(page, 'cards, Indonesian');
  await page.selectOption('#lang', 'en');

  // the real server (the Node adapter) behind the cards
  await page.goto(url);
  await page.check('input[name="data"][value="api"]');
  await page.waitForFunction(() => document.querySelector('#invoices ul.pg-cards')?.getAttribute('aria-busy') === 'false' && document.querySelectorAll('#invoices ul.pg-cards > li').length === 20);
  check((await status(page)) === '20 of 133', 'the Node adapter answers the cards');
  await page.tap('#invoices [data-pg-key="show-more"]');
  await page.waitForFunction(() => document.querySelectorAll('#invoices ul.pg-cards > li').length === 40 && document.querySelector('#invoices ul.pg-cards')?.getAttribute('aria-busy') === 'false');
  check((await status(page)) === '40 of 133', 'Show more asks the Node adapter for page 2');
  await axe(page, 'cards, real server');

  // sideways: the same view as a table (page 2 of 20 rows), and back
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.waitForFunction(() => document.querySelector('#invoices')?.getAttribute('data-pg-layout') === 'table');
  await page.waitForFunction(() => document.querySelector('#invoices table')?.getAttribute('aria-busy') === 'false');
  check((await status(page)) === '21–40 of 133', 'wide again: the table shows page 2');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('#invoices')?.getAttribute('data-pg-layout') === 'cards' && document.querySelector('#invoices ul.pg-cards')?.getAttribute('aria-busy') === 'false');
  check((await status(page)) === '40 of 133', 'narrow again: forty cards');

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
      await phone(name, browser, served.url);
    } finally {
      await browser.close();
    }
  }
} finally {
  await served.close();
}
console.log(failures === 0 ? 'all browser checks pass' : failures + ' browser checks failed');
if (failures) process.exit(1);
