// SPDX-License-Identifier: MIT
// Runs the docs' own code in a real browser: every example of the gallery (no errors, what it says it does, axe at desktop
// and phone width, no sideways scroll), every "Full page" tab saved as a file, and the programs of the manual (the one-file
// table, the Node server and the PHP pages), with their code taken out of the manual's Markdown. So the docs cannot drift from
// what the library does.
//
//   npx playwright install chromium   (once; BROWSERS=chromium,firefox,webkit to run more)
//   npm run check:docs
//
// The library is loaded from the CDN addresses the docs name; requests to them are answered with this repo's built files.
// The PHP part needs PHP with pdo_sqlite, and is skipped without it unless PLAIDGRID_REQUIRE_PHP=1 (as in CI).

import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { chromium, firefox, webkit } from 'playwright';
import type { Browser, BrowserContext, BrowserType, Page } from 'playwright';
import { buildExamples, fullPage, readExamples, serveExamples } from './examples.ts';
import type { Example } from './examples.ts';

const root = join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const engines: Record<string, BrowserType> = { chromium, firefox, webkit };
const wanted = (process.env.BROWSERS ?? 'chromium').split(',').map((s) => s.trim()).filter(Boolean);
const only = process.env.ONLY; // one example's name, to work on it

let failures = 0;
let passes = 0;
function check(ok: unknown, what: string): void {
  if (ok) passes++;
  else {
    failures++;
    console.log('    FAIL ' + what);
  }
}

async function axe(page: Page, label: string): Promise<void> {
  await page.evaluate(axeSource);
  const violations = await page.evaluate(async () => {
    const a = (globalThis as unknown as { axe: { run: (ctx: unknown, opts: unknown) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const r = await a.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
    return r.violations.map((v) => v.id + ' at ' + v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', '));
  });
  check(violations.length === 0, 'axe: ' + label + '\n         ' + violations.join('\n         '));
}

// only the current minor version is answered, so a CDN link left on an old one fails the check
const minor = (JSON.parse(readFileSync(join(root, 'packages', 'dom', 'package.json'), 'utf8')) as { version: string }).version.replace(/\.\d+$/, '');
const cdnFile = new RegExp('/npm/@plaidgrid/(core|dom)@' + minor.replaceAll('.', '\\.') + '/(.+)$');

/** Answers the CDN addresses in the docs with this repo's built files, as jsDelivr will serve them once published. */
async function localCdn(context: BrowserContext): Promise<void> {
  await context.route('https://cdn.jsdelivr.net/npm/**', (route) => {
    const found = cdnFile.exec(new URL(route.request().url()).pathname);
    if (!found) return route.abort();
    const body = readFileSync(join(root, 'packages', found[1], found[2]));
    const type = found[2].endsWith('.css') ? 'text/css' : 'text/javascript';
    return route.fulfill({ body, contentType: type, headers: { 'access-control-allow-origin': '*' } });
  });
}

interface Watched {
  page: Page;
  context: BrowserContext;
  errors: string[];
}

async function open(browser: Browser, url: string, width = 1200, javaScriptEnabled = true): Promise<Watched> {
  const context = await browser.newContext({ viewport: { width, height: 900 }, javaScriptEnabled, acceptDownloads: true });
  await localCdn(context);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  return { page, context, errors };
}

/** The text of one file inside a zip, such as a sheet of an .xlsx. */
function zipEntry(zip: Buffer, name: string): string {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  let at = zip.readUInt32LE(end + 16);
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    const nameLength = zip.readUInt16LE(at + 28);
    if (zip.toString('utf8', at + 46, at + 46 + nameLength) === name) {
      const local = zip.readUInt32LE(at + 42);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const body = zip.subarray(start, start + zip.readUInt32LE(at + 20));
      return (zip.readUInt16LE(at + 10) === 8 ? inflateRawSync(body) : body).toString('utf8');
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return '';
}

const ROWS = '#invoices tbody tr[data-pg-id]';
const count = (page: Page, selector: string) => page.locator(selector).count();
const text = async (page: Page, selector: string) => ((await page.textContent(selector)) ?? '').trim();
const column = (page: Page, id: string) => page.$$eval(ROWS, (rows, id) => rows.map((r) => r.children[Array.from(r.closest('table')!.querySelectorAll('thead th')).findIndex((h) => h.getAttribute('data-pg-col') === id)]?.textContent?.trim() ?? ''), id);
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const waitText = (page: Page, selector: string, part: string) =>
  page.waitForFunction(([s, p]) => (document.querySelector(s)?.textContent ?? '').includes(p), [selector, part] as const, { timeout: 5000 });

/** What each example says it does. */
const BEHAVIOUR: Record<string, (page: Page) => Promise<void>> = {
  'zero-configuration': async (page) => {
    check((await count(page, ROWS)) === 20, '20 rows a page');
    await page.fill('#invoices input[type="search"]', 'warung');
    await waitText(page, '#invoices .pg-status', 'of');
    await page.waitForFunction(() => Array.from(document.querySelectorAll('#invoices tbody tr[data-pg-id]')).every((r) => r.textContent!.includes('Warung')));
    check((await count(page, ROWS)) > 0, 'search finds rows');
  },
  'features-on-off': async (page) => {
    check((await count(page, '#invoices input[type="search"]')) === 0, 'no search box');
    check((await count(page, '#invoices input[type="checkbox"]')) === 0, 'no check boxes');
    check((await count(page, '#invoices summary')) === 0, 'no menus');
    check((await count(page, ROWS)) === 5, '5 rows');
  },
  'default-order': async (page) => {
    check((await text(page, '#order')).includes('default'), 'starts in the default order');
    await page.locator('#invoices th[data-pg-col="amount"] button').click(); // its name says it is sorted second
    check((await text(page, '#order')) === 'Order: amount', 'the chosen order shows');
  },
  'page-sizes': async (page) => {
    check((await count(page, ROWS)) === 10, '10 rows at the start');
    const sizes = await page.$$eval('#invoices .pg-size option', (o) => o.map((x) => x.textContent));
    check(sizes.join() === '5,10,25,50', 'sizes 5, 10, 25, 50: ' + sizes.join());
    await page.selectOption('#invoices .pg-size select', '25');
    check((await count(page, ROWS)) === 25, '25 rows after choosing 25');
  },
  'several-tables': async (page) => {
    check((await count(page, '#late tbody tr[data-pg-id]')) === 5 && (await count(page, '#draft tbody tr[data-pg-id]')) === 5, 'two tables of 5');
  },
  'column-types': async (page) => {
    check((await text(page, '#invoices .pg-status')) === '1–8 of 133', 'English status');
    await page.selectOption('#locale', 'id-ID');
    check((await text(page, '#invoices .pg-status')) === '1–8 dari 133', 'Indonesian status');
    check((await column(page, 'amount'))[0].startsWith('Rp'), 'rupiah: ' + (await column(page, 'amount'))[0]);
    check(/^\d+$/.test((await column(page, 'days'))[0]), 'days are whole numbers: ' + (await column(page, 'days'))[0]);
    check((await column(page, 'share'))[0].endsWith('%'), 'share is a percentage');
  },
  'custom-cells': async (page) => {
    check((await count(page, ROWS + ' .badge')) === 8, 'a badge in every row');
    check((await count(page, ROWS + ' a[href^="#INV"]')) === 8, 'a link in every row');
    await page.locator(ROWS + ' button', { hasText: 'Remind' }).first().click();
    check((await text(page, '#said')).startsWith('Reminder for INV'), 'the button works');
  },
  'hidden-and-moved-columns': async (page) => {
    check((await count(page, '#invoices th[data-pg-col="note"]')) === 0, 'note hidden');
    await click(page, 'Show or hide the note');
    check((await count(page, '#invoices th[data-pg-col="note"]')) === 1, 'note shown');
    await click(page, 'Put the amount first');
    check((await page.getAttribute('#invoices thead th[data-pg-col]', 'data-pg-col')) === 'amount', 'amount first');
    await click(page, 'Widen the client');
    check((await page.getAttribute('#invoices colgroup col[style]:nth-of-type(n+2)', 'style'))!.includes('width'), 'a width is set');
  },
  'row-click': async (page) => {
    await page.locator(ROWS + ' button.pg-open').first().click();
    check((await text(page, '#details')).includes('"no": "INV-2026-0001"'), 'the row shows');
  },
  filters: async (page) => {
    await page.locator('#invoices summary', { hasText: 'Filters' }).click();
    await page.getByLabel('Late', { exact: true }).check();
    await click(page, 'Apply');
    check((await column(page, 'status')).every((s) => s === 'Late'), 'only late rows');
    check((await text(page, '#query')).includes('status=late'), 'the query shows the filter');
  },
  'own-filter-controls': async (page) => {
    await page.selectOption('#status', 'late');
    check((await column(page, 'status')).every((s) => s === 'late') && (await count(page, ROWS)) > 0, 'only late rows');
    await page.check('#monthly');
    check((await column(page, 'monthly')).every((s) => s === 'Yes'), 'only monthly rows');
    await click(page, 'Clear');
    check((await text(page, '#invoices .pg-status')) === '1–8 of 133', 'cleared');
  },
  editing: async (page) => {
    const client = ROWS + ':first-child [data-pg-cell="client"] .pg-edit';
    await page.locator(client).click();
    await page.fill('.pg-editor input', 'Toko Baru');
    await page.keyboard.press('Enter');
    await waitText(page, '#saved', 'Toko Baru');
    await page.waitForSelector('.pg-editor', { state: 'detached' });
    check((await column(page, 'client'))[0] === 'Toko Baru', 'the new name shows');
    await page.check('#fail');
    await page.locator(client).click();
    await page.fill('.pg-editor input', 'Toko Lain');
    await page.keyboard.press('Enter');
    await waitText(page, '.pg-editor .pg-edit-error', 'server said no');
    await axe(page, 'with a refused change open');
    await page.keyboard.press('Escape');
    check((await column(page, 'client'))[0] === 'Toko Baru', 'a refused change keeps the old value');
  },
  selection: async (page) => {
    await click(page, 'Select the late ones');
    await click(page, 'Show what is selected');
    check((await text(page, '#result')).includes('30 rows'), 'the 30 late rows: ' + (await text(page, '#result')));
    await click(page, 'Clear');
    await page.locator('#invoices thead input[type="checkbox"]').check();
    await page.locator('#invoices button', { hasText: 'Select all 133 matching rows' }).click();
    await click(page, 'Show what is selected');
    check((await text(page, '#result')).includes('133 rows'), 'all matching: ' + (await text(page, '#result')));
  },
  'rows-from-json': async (page) => {
    check((await count(page, ROWS)) === 8, 'rows from the file');
  },
  'server-rows': async (page) => {
    await page.waitForSelector(ROWS);
    await click(page, 'Next page');
    await waitText(page, '#invoices .pg-status', '9–16');
    check((await text(page, '#asked')).includes('page=2'), 'asked for page 2: ' + (await text(page, '#asked')));
    await page.check('#fail');
    await click(page, 'Next page');
    await page.waitForSelector('#invoices .pg-error:not([hidden])');
    await click(page, 'Try again');
    await page.waitForSelector('#invoices .pg-error', { state: 'hidden' });
    await waitText(page, '#invoices .pg-status', '17–24');
    check(true, 'recovers after a failure');
  },
  'printed-table': async (page) => {
    check((await page.locator('table#invoices').isHidden()) === true, 'the printed table is replaced');
    const drawn = '.demo .pg-root tbody tr[data-pg-id]';
    check((await count(page, drawn)) === 5, '5 of 8 rows a page');
    await page.fill('.demo .pg-root input[type="search"]', 'studio');
    await page.waitForFunction(() => document.querySelectorAll('.demo .pg-root tbody tr[data-pg-id]').length === 2);
    check((await count(page, drawn + ' a')) === 2, 'printed links stay');
  },
  'printed-table-with-server': async (page) => {
    check(await page.locator('nav[data-pg-for="invoices"]').isHidden(), 'the printed pager is hidden');
    check((await text(page, '.demo .pg-root .pg-status')) === '1–5 of 133', 'the printed page as it is');
    await page.locator('.demo .pg-root').getByRole('button', { name: 'Next page' }).click();
    await waitText(page, '.demo .pg-root .pg-status', '6–10');
    check(true, 'the next page arrives');
  },
  events: async (page) => {
    await click(page, 'Client');
    check((await text(page, '#log')).startsWith('sort → page 1 of 17, 133 match'), 'the log says: ' + (await text(page, '#log')).split('\n')[0]);
    await page.locator(ROWS + ' input').first().check();
    check((await text(page, '#log')).startsWith('selection → '), 'a selection is logged');
  },
  'control-from-code': async (page) => {
    await click(page, 'Search “warung”');
    check((await text(page, '#query')).includes('q=warung'), 'search');
    await click(page, 'Reset everything');
    await click(page, 'Sort by amount');
    await click(page, 'Only late');
    await click(page, 'Go to page 3');
    check((await text(page, '#query')).includes('status=late&sort=amount&page=3'), 'filter, sort and page: ' + (await text(page, '#query')));
    await click(page, '50 per page');
    await click(page, 'Select this page');
    check((await text(page, '#invoices .pg-status')).includes('selected'), 'selected');
    await click(page, 'Open “status=paid, biggest first”');
    check((await column(page, 'status')).every((s) => s === 'paid'), 'paid rows');
    await click(page, '“Show more” instead of pages');
    check(await page.locator('#invoices .pg-more').isVisible(), 'the Show more button');
    await click(page, 'Reset everything');
    check((await text(page, '#query')) === 'toQuery(): ""', 'reset');
  },
  'change-rows': async (page) => {
    check((await text(page, '#invoices .pg-status')) === '1–8 of 30', '30 rows');
    await click(page, 'Add an invoice');
    check((await text(page, '#invoices .pg-status')) === '1–8 of 31' && (await column(page, 'client'))[0] === 'Toko Baru', 'added on top');
    await page.locator(ROWS + ' input').first().check();
    await click(page, 'Mark selected as paid');
    check((await column(page, 'status'))[0] === 'paid', 'marked paid');
    await click(page, 'Delete selected');
    check((await text(page, '#invoices .pg-status')) === '1–8 of 30', 'deleted');
  },
  'save-a-view': async (page) => {
    await click(page, 'Client');
    await page.reload();
    await page.waitForSelector(ROWS);
    check((await page.getAttribute('#invoices th[data-pg-col="client"]', 'aria-sort')) === 'ascending', 'the sort comes back');
    // the load event of the new page, listened for before the click that reloads
    await Promise.all([page.waitForEvent('load'), click(page, 'Forget and reload')]);
    await page.waitForSelector(ROWS);
    check((await page.getAttribute('#invoices th[data-pg-col="client"]', 'aria-sort')) === null, 'forgotten');
  },
  'view-in-the-address': async (page) => {
    await page.getByRole('link', { name: 'Late, biggest first' }).click();
    await page.waitForSelector(ROWS);
    check(page.url().includes('status=late'), 'the address holds the view');
    check((await column(page, 'status')).every((s) => s === 'late'), 'late rows from the link');
    await click(page, 'Invoice');
    check(page.url().includes('sort=no'), 'a change writes the address');
    await page.goBack();
    await page.waitForFunction(() => !location.search.includes('sort=no'));
    check(true, 'Back undoes it');
  },
  'csv-export': async (page) => {
    const [download] = await Promise.all([page.waitForEvent('download'), click(page, 'Download every matching row')]);
    const saved = readFileSync(await download.path(), 'utf8');
    check(download.suggestedFilename() === 'invoices.csv', 'the file name');
    check(saved.startsWith('﻿Invoice,Client,Due,Amount\r\n') && saved.split('\r\n').length === 135, 'a header and 133 rows');
    check((await text(page, '#preview')).includes('INV-2026-0001'), 'a preview');
  },
  'excel-export': async (page) => {
    const [download] = await Promise.all([page.waitForEvent('download'), click(page, 'Download every matching row')]);
    check(download.suggestedFilename() === 'invoices.xlsx', 'the file name');
    const sheet = zipEntry(readFileSync(await download.path()), 'xl/worksheets/sheet1.xml');
    check(sheet.split('<row ').length === 135, 'a header and 133 rows: ' + (sheet.split('<row ').length - 1));
  },
  'pinned-columns': async (page) => {
    const scroller = '#invoices .pg-scroll';
    const at = async (id: string) => (await page.locator('#invoices thead th[data-pg-col="' + id + '"]').boundingBox())!.x;
    check((await page.$eval(scroller, (e) => e.scrollWidth - e.clientWidth)) > 100, 'the table is wider than its box');
    const before = [await at('no'), await at('amount')];
    await page.$eval(scroller, (e) => (e.scrollLeft = e.scrollWidth));
    check(Math.abs((await at('no')) - before[0]) < 2 && Math.abs((await at('amount')) - before[1]) < 2, 'the two pinned columns stay');
    await page.locator('#invoices summary', { hasText: 'Columns' }).click();
    await click(page, 'Pin Client');
    const order = await page.$$eval('#invoices thead th[data-pg-col]', (ths) => ths.map((t) => t.getAttribute('data-pg-col')));
    check(order[1] === 'client', 'a pinned column moves next to the others: ' + order.join());
  },
  'drag-columns': async (page) => {
    const box = async (id: string) => (await page.locator('#invoices thead th[data-pg-col="' + id + '"]').boundingBox())!;
    const from = await box('amount');
    const to = await box('client');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 4, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    check((await text(page, '#order')) === 'Order: no, amount, client, due', 'amount dragged before client: ' + (await text(page, '#order')));
  },
  languages: async (page) => {
    await page.selectOption('#language', 'id');
    check((await text(page, '#invoices label')) === 'Cari', 'Indonesian');
    check((await column(page, 'status'))[0] !== 'late', 'translated values');
    await page.selectOption('#language', 'own');
    check((await text(page, '#invoices label')) === 'Find an invoice', 'own words');
    check((await text(page, '#invoices .pg-status')) === 'Invoices 1 to 8 of 133', 'own status line');
  },
  theming: async (page) => {
    for (const look of ['brand', 'compact', 'dark', 'striped', 'scroll', 'rtl']) {
      await page.selectOption('#look', look);
      check((await page.getAttribute('#invoices', 'class'))!.split(' ').includes(look), 'the look ' + look);
      await axe(page, 'the look ' + look);
    }
    check((await page.getAttribute('#invoices', 'dir')) === 'rtl', 'right to left');
  },
  'your-own-css': async (page) => {
    check(!(await page.getAttribute('#invoices', 'class'))!.split(' ').includes('pg'), 'no pg class');
    check((await count(page, ROWS)) === 8, 'rows drawn');
    check((await page.$eval('#invoices .pg-selection', (e) => getComputedStyle(e).display)) === 'none', 'hidden parts stay hidden');
  },
  'phone-cards': async (page) => {
    const cards = '#invoices .pg-card';
    await page.waitForSelector(cards);
    check((await count(page, cards)) === 6, 'cards, 6 at first');
    await page.locator('#invoices .pg-more').click();
    await page.waitForFunction(() => document.querySelectorAll('#invoices .pg-card').length === 12);
    await click(page, 'Full width');
    await page.waitForSelector(ROWS);
    check((await count(page, cards)) === 0, 'a table when wide');
    await click(page, 'Phone width');
    await page.waitForSelector(cards);
    check(true, 'cards again');
  },
  'endless-cards': async (page) => {
    const cards = '#invoices .pg-card';
    await page.waitForSelector(cards);
    const first = await count(page, cards);
    await page.$eval('.phone-scroll', (e) => (e.scrollTop = e.scrollHeight));
    await page.waitForFunction((n) => document.querySelectorAll('#invoices .pg-card').length > n, first);
    check(true, 'more cards load at the end of the list');
  },
  'plaid-grid-element': async (page) => {
    check((await count(page, '#people tbody tr[data-pg-id]')) === 5, '5 of 8 people');
    await page.fill('#people input[type="search"]', 'bali');
    await waitText(page, '#said', 'change');
    check((await count(page, '#people tbody tr[data-pg-id]')) === 2, 'two people in Bali');
    await page.locator('#people thead input[type="checkbox"]').check();
    await waitText(page, '#said', 'selection');
  },
  'your-own-markup': async (page) => {
    check((await count(page, '#list li')) === 5, '5 items');
    await click(page, 'Next');
    check((await text(page, '#status')) === '6–10 of 133', 'page 2');
    await page.fill('#search', 'warung');
    check((await text(page, '#list li:first-child')).includes('Warung Bu Sri'), 'search');
  },
};

/** Waits until the example has drawn something. */
async function drawn(page: Page): Promise<void> {
  await page.waitForSelector('.demo .pg-root tbody tr, .demo .pg-card, #list li, #late tbody tr', { timeout: 8000 });
}

async function checkExample(browser: Browser, base: string, example: Example): Promise<void> {
  console.log('  ' + example.slug);
  const { page, context, errors } = await open(browser, base + example.slug + '.html');
  try {
    await drawn(page);
    check(BEHAVIOUR[example.slug], 'this example has no behaviour check');
    await axe(page, 'at the start');
    await BEHAVIOUR[example.slug]?.(page);
    // the code tabs: one panel at a time, and arrows move between them
    const tabs = await count(page, '.tabs [role="tab"]');
    check(tabs >= 2, 'code tabs');
    await page.locator('.tabs [role="tab"]').nth(1).click();
    check((await count(page, '.tabs [role="tabpanel"]:visible')) === 1, 'one panel shows');
    await page.keyboard.press('ArrowRight');
    check((await count(page, '.tabs [role="tab"][aria-selected="true"]')) === 1, 'arrows move between tabs');
    check(errors.length === 0, 'no errors in the page: ' + errors.join(' | '));
  } catch (e) {
    check(false, String(e).split('\n')[0] + (errors.length ? ' | ' + errors.join(' | ') : ''));
  }
  await context.close();

  // at phone width: the same page without sideways scrolling
  const phone = await open(browser, base + example.slug + '.html', 390);
  try {
    await drawn(phone.page);
    const wide = await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(wide <= 0, 'no sideways scroll at 390 px (' + wide + ' px over)');
    await axe(phone.page, 'at phone width');
    check(phone.errors.length === 0, 'no errors at phone width: ' + phone.errors.join(' | '));
  } catch (e) {
    check(false, 'phone width: ' + String(e).split('\n')[0]);
  }
  await phone.context.close();
}

/** The "Full page" tab, saved as a file and opened, as a reader would. */
async function checkFullPage(browser: Browser, example: Example, dir: string): Promise<void> {
  const file = join(dir, example.slug + '.html');
  writeFileSync(file, fullPage(example));
  const { page, context, errors } = await open(browser, pathToFileURL(file).href);
  try {
    await page.waitForSelector('.pg-root tbody tr, .pg-card, #list li', { timeout: 8000 });
    check(errors.length === 0, 'full page of ' + example.slug + ': ' + errors.join(' | '));
  } catch (e) {
    check(false, 'full page of ' + example.slug + ' draws: ' + String(e).split('\n')[0] + ' ' + errors.join(' | '));
  }
  await context.close();
}

// ------------------------------------------------------------------------------------------------ the manual's programs

/** The code block the line <!-- file: name --> marks in a manual page. */
function manualBlock(page: string, name: string): string {
  const source = readFileSync(join(root, 'docs', 'manual', page), 'utf8').replace(/\r/g, '');
  const at = source.indexOf('<!-- file: ' + name + ' -->');
  const found = at < 0 ? null : /```\w*\n([\s\S]*?)\n```/.exec(source.slice(at));
  if (!found) throw new Error('docs/manual/' + page + ' has no code block marked ' + name);
  return found[1];
}

/** The first ```html block of a page that starts with a doctype. */
function firstPage(page: string): string {
  const source = readFileSync(join(root, 'docs', 'manual', page), 'utf8').replace(/\r/g, '');
  const found = /```html\n(<!doctype html>[\s\S]*?)\n```/.exec(source);
  if (!found) throw new Error('docs/manual/' + page + ' has no full page');
  return found[1];
}

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const address = s.address();
      s.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
    });
  });

async function waitFor(url: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error('nothing answers at ' + url);
}

async function checkFirstTable(browser: Browser, dir: string): Promise<void> {
  console.log('  manual: the one-file table');
  const source = firstPage('first-table.md');
  const steps: [string, string][] = [
    ['as written', source],
    [
      'with the four changes of "Make it yours"',
      source
        .replace("{ id: 'amount', title: 'Amount', kind: 'decimal', sortable: true },", "{ id: 'amount', title: 'Amount', kind: 'decimal', sortable: true, format: 'idr' },\n        { id: 'paid', title: 'Paid', kind: 'bool' },")
        .replaceAll("amount: '6325000' }", "amount: '6325000', paid: true }")
        .replace('    });\n\n    // 2.', "      filters: [{ name: 'min', column: 'amount', op: 'gte' }],\n      paging: { size: 2 },\n    });\n\n    // 2.")
        .replace('source: localRows(rows) });', "source: localRows(rows), locale: 'id-ID' });"),
    ],
  ];
  for (const [label, html] of steps) {
    const file = join(dir, 'table.html');
    writeFileSync(file, html);
    const { page, context, errors } = await open(browser, pathToFileURL(file).href);
    try {
      await page.waitForSelector('#invoices tbody tr[data-pg-id]', { timeout: 8000 });
      if (label !== 'as written') {
        check((await column(page, 'amount'))[0].startsWith('Rp'), 'rupiah');
        check((await column(page, 'paid'))[0] === 'Yes', 'Yes for the paid column');
        check((await count(page, '#invoices summary')) === 2, 'the Filters button appears');
        check((await count(page, ROWS)) === 2, 'two rows a page');
      } else check((await count(page, ROWS)) === 5, 'five rows');
      check(errors.length === 0, label + ': ' + errors.join(' | '));
    } catch (e) {
      check(false, 'the one-file table ' + label + ': ' + String(e).split('\n')[0] + ' ' + errors.join(' | '));
    }
    await context.close();
  }
}

/** The chapter's project folder: its table, its page and its server, with the packages in node_modules as npm installs them. */
function nodeProject(dir: string): void {
  mkdirSync(join(dir, 'node_modules', '@plaidgrid'), { recursive: true });
  for (const name of ['core', 'server']) {
    for (const part of ['package.json', 'dist']) cpSync(join(root, 'packages', name, part), join(dir, 'node_modules', '@plaidgrid', name, part), { recursive: true });
  }
  writeFileSync(join(dir, 'package.json'), '{ "type": "module" }\n');
  writeFileSync(join(dir, 'invoices.table.json'), manualBlock('server-node.md', 'invoices.table.json'));
  writeFileSync(join(dir, 'index.html'), manualBlock('server-node.md', 'index.html'));
}

async function checkNodeServer(browser: Browser, dir: string): Promise<void> {
  console.log('  manual: the Node server');
  nodeProject(dir);
  const port = await freePort();
  const server = manualBlock('server-node.md', 'server.mjs');
  writeFileSync(join(dir, 'server.mjs'), server.replace("listen(3000, '127.0.0.1'", 'listen(' + port + ", '127.0.0.1'"));
  let log = '';
  const child = spawn(process.execPath, ['server.mjs'], { cwd: dir });
  child.stderr.on('data', (d) => (log += d));
  const url = 'http://127.0.0.1:' + port + '/';
  try {
    await waitFor(url);
    const { page, context, errors } = await open(browser, url);
    await page.waitForSelector(ROWS, { timeout: 8000 });
    check((await text(page, '#invoices .pg-status')) === '1–10 dari 500' || (await text(page, '#invoices .pg-status')) === '1–10 of 500', 'the status line: ' + (await text(page, '#invoices .pg-status')));
    await page.fill('#invoices input[type="search"]', 'warung');
    await waitText(page, '#invoices .pg-status', '100');
    check((await column(page, 'client')).every((c) => c === 'Warung Bu Sri'), 'the server searches');
    await click(page, 'Amount');
    await page.waitForFunction(() => location.search.includes('sort=amount'));
    await page.waitForLoadState('networkidle');
    const amounts = (await column(page, 'amount')).map((a) => Number(a.replace(/[^\d]/g, '')));
    check(amounts.every((a, i) => i === 0 || a >= amounts[i - 1]), 'the server sorts: ' + amounts.slice(0, 4).join(', '));
    await page.locator('#invoices summary', { hasText: 'Filters' }).click();
    await page.getByLabel('late', { exact: true }).check();
    await click(page, 'Apply');
    await waitText(page, '#invoices .pg-status', '25');
    check((await column(page, 'status')).every((s) => s === 'late'), 'the server filters');
    check(errors.length === 0, 'the Node page: ' + errors.join(' | '));
    await context.close();
    const bad = await (await fetch(url + 'api/invoices?sort=nope&status=lost&per_page=10000')).json();
    check(bad.perPage === 100 && bad.ignored.length === 3, 'bad values are left out: ' + JSON.stringify(bad.ignored));
  } catch (e) {
    check(false, 'the Node server chapter: ' + String(e).split('\n')[0] + ' ' + log);
  } finally {
    child.kill();
  }
}

/** The chapter's "act on the selected rows" function, run against the chapter's own database. */
function checkNodeSelection(dir: string): void {
  const server = manualBlock('server-node.md', 'server.mjs').replace(/listen\(3000, '127\.0\.0\.1'/, "listen(0, '127.0.0.1'");
  const test = `
const count = () => db.prepare("SELECT COUNT(*) AS n FROM invoices WHERE status = 'paid'").get().n;
const paid = count();
markPaid({ allMatching: false, ids: ['INV-0001'], except: [], query: '' });
const one = count() - paid;
markPaid({ allMatching: true, ids: [], except: ['INV-0004', 'INV-0008'], query: 'status=draft' });
const drafts = db.prepare("SELECT COUNT(*) AS n FROM invoices WHERE status = 'draft'").get().n;
let refused = false;
try { markPaid({ allMatching: true, ids: [], except: [], query: 'status=nope' }); } catch { refused = true; }
console.log(JSON.stringify({ one, drafts, refused }));
process.exit(0);
`;
  writeFileSync(join(dir, 'selection.mjs'), server + '\n' + manualBlock('server-node.md', 'mark-paid.js') + '\n' + test);
  const ran = spawnSync(process.execPath, ['selection.mjs'], { cwd: dir, encoding: 'utf8' });
  const line = (ran.stdout ?? '').trim().split('\n').pop() ?? '';
  check(line === '{"one":1,"drafts":2,"refused":true}', 'marking the selection (Node): ' + line + ' ' + ran.stderr);
}

function phpReady(): string | null {
  const php = spawnSync('php', ['-r', 'exit(extension_loaded("pdo_sqlite") && extension_loaded("mbstring") ? 0 : 3);']);
  return php.status === 0 ? 'php' : null;
}

async function checkPhp(browser: Browser, dir: string): Promise<void> {
  console.log('  manual: the PHP pages');
  const php = phpReady();
  if (!php) {
    check(process.env.PLAIDGRID_REQUIRE_PHP !== '1', 'PHP with pdo_sqlite is needed');
    console.log('    skipped: no PHP with pdo_sqlite');
    return;
  }
  mkdirSync(join(dir, 'vendor'), { recursive: true });
  const autoload = join(root, 'packages', 'php', 'autoload.php').replaceAll('\\', '/');
  writeFileSync(join(dir, 'vendor', 'autoload.php'), "<?php require '" + autoload + "';\n");
  writeFileSync(join(dir, 'invoices.table.json'), manualBlock('server-node.md', 'invoices.table.json')); // the same file
  for (const [page, name] of [['server-php.md', 'setup.php'], ['server-php.md', 'api.php'], ['server-php.md', 'index.html'], ['server-php.md', 'printed.php'], ['server-php.md', 'mark-paid.php']]) {
    writeFileSync(join(dir, name), manualBlock(page, name));
  }
  const setup = spawnSync(php, ['setup.php'], { cwd: dir, encoding: 'utf8' });
  check(setup.status === 0 && setup.stdout.includes('500 invoices'), 'setup.php: ' + setup.stdout + setup.stderr);
  const port = await freePort();
  let log = '';
  const child: ChildProcess = spawn(php, ['-S', '127.0.0.1:' + port], { cwd: dir });
  child.stderr!.on('data', (d) => (log += d));
  const url = 'http://127.0.0.1:' + port + '/';
  try {
    await waitFor(url);
    // index.html with api.php
    const one = await open(browser, url);
    await one.page.waitForSelector(ROWS, { timeout: 8000 });
    await one.page.fill('#invoices input[type="search"]', 'warung');
    await waitText(one.page, '#invoices .pg-status', '100');
    await click(one.page, 'Amount');
    await one.page.waitForFunction(() => location.search.includes('sort=amount'));
    await one.page.waitForLoadState('networkidle');
    check((await column(one.page, 'client')).every((c) => c === 'Warung Bu Sri'), 'api.php searches and sorts');
    check(one.errors.length === 0, 'index.html: ' + one.errors.join(' | '));
    await one.context.close();

    // printed.php, taken over
    const two = await open(browser, url + 'printed.php');
    await two.page.waitForSelector('.pg-root tbody tr[data-pg-id]', { timeout: 8000 });
    check(await two.page.locator('nav[data-pg-for]').isHidden(), 'the printed pager is hidden');
    check((await text(two.page, '.pg-root .pg-status')).includes('500'), 'the total from the server');
    await two.page.locator('.pg-root').getByRole('button', { name: 'Next page' }).click();
    await waitText(two.page, '.pg-root .pg-status', '11');
    check(two.errors.length === 0, 'printed.php: ' + two.errors.join(' | '));
    await two.context.close();

    // printed.php without JavaScript
    const off = await open(browser, url + 'printed.php?page=999', 1200, false);
    check((await count(off.page, '#invoices tbody tr')) === 10, 'the last page is printed without JavaScript');
    await off.page.getByRole('link', { name: '1', exact: true }).click();
    check((await count(off.page, '#invoices tbody tr')) === 10, 'its links work');
    await off.page.fill('input[name="q"]', 'warung');
    await off.page.getByRole('button', { name: 'Search' }).click();
    check((await off.page.textContent('#invoices tbody'))!.includes('Warung Bu Sri'), 'its search form works');
    await off.context.close();

    // marking the selection
    const post = (body: unknown) => fetch(url + 'mark-paid.php', { method: 'POST', body: JSON.stringify(body) });
    const paid = async () => (await (await fetch(url + 'api.php?status=paid')).json()).total as number;
    const before = await paid();
    await post({ allMatching: false, ids: ['INV-0001'], except: [], query: '' });
    check((await paid()) === before + 1, 'one marked paid (PHP)');
    await post({ allMatching: true, ids: [], except: ['INV-0004', 'INV-0008'], query: 'status=draft' });
    check((await (await fetch(url + 'api.php?status=draft')).json()).total === 2, 'all matching but two (PHP)');
    check((await post({ allMatching: true, ids: [], except: [], query: 'status=nope' })).status === 400, 'a bad query is refused (PHP)');
    check(!/PHP (Warning|Fatal|Notice|Deprecated)/.test(log), 'no PHP warnings: ' + log.split('\n').filter((l) => l.includes('PHP ')).join(' | '));
  } catch (e) {
    check(false, 'the PHP chapter: ' + String(e).split('\n')[0] + ' ' + log.slice(-600));
  } finally {
    child.kill();
  }
}

// ------------------------------------------------------------------------------------------------ run

const examples = readExamples().filter((e) => !only || e.slug === only);
const out = buildExamples();
const served = await serveExamples(0, out);
const scratch = mkdtempSync(join(tmpdir(), 'plaidgrid-docs-'));
for (const name of wanted) {
  const browser = await engines[name].launch(name === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  console.log(name + ' ' + browser.version());
  for (const example of examples) await checkExample(browser, served.url, example);
  if (!only) {
    for (const example of examples.filter((e) => e.fullPage)) await checkFullPage(browser, example, scratch);
    const index = await open(browser, served.url);
    check((await count(index.page, '.cards a')) === examples.length, 'the index lists every example');
    await axe(index.page, 'the index');
    await index.context.close();
    await checkFirstTable(browser, scratch);
    const node = mkdtempSync(join(tmpdir(), 'plaidgrid-node-'));
    await checkNodeServer(browser, node);
    checkNodeSelection(node);
    const php = mkdtempSync(join(tmpdir(), 'plaidgrid-php-'));
    await checkPhp(browser, php);
    for (const dir of [node, php]) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  await browser.close();
}
rmSync(scratch, { recursive: true, force: true });
await served.close();
console.log(passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
