// SPDX-License-Identifier: MIT
// The React package the way an app uses it: the packages are packed as npm would ship them, installed into a copy of
// examples/react next to React and Vite, type-checked and built by the app's own tools, and then used in real browsers. It runs
// the production build and a development build, where React's StrictMode mounts everything twice and React says what it dislikes;
// any warning fails the check.
//
//   npm run check:react     (BROWSERS=chromium,firefox,webkit by default; SHOTS=dir saves pictures)

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { axe, finish, inBrowsers, install, says, serve, shots, until } from './app-check.ts';
import type { Check } from './app-check.ts';

/** Installs the packed packages into a copy of the example and builds it twice. */
function buildApp(): string {
  const { app, run } = install('react', ['core', 'dom', 'react']);
  run(['run', 'build']);
  run(['exec', '--', 'vite', 'build', '--mode', 'development', '--outDir', 'dist-dev', '--minify', 'false'], { NODE_ENV: 'development' });
  return app;
}

async function use(page: Page, check: Check, label: string): Promise<void> {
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
}

const app = process.env.APP_DIR ?? buildApp();
const live = await serve(join(app, 'dist'));
const dev = await serve(join(app, 'dist-dev'));
try {
  await inBrowsers([{ label: 'development build', url: dev.url }, { label: 'production build', url: live.url }], use);
} finally {
  live.close();
  dev.close();
  if (!process.env.APP_DIR) rmSync(app, { recursive: true, force: true });
}
finish();
