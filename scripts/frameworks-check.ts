// SPDX-License-Identifier: MIT
// The Vue, Svelte and Angular packages the way apps use them: packed as npm would ship them, installed into copies of
// examples/{vue,svelte,angular}, type-checked and built by each framework's own tools (templates included), and then used in
// real browsers, as a production and a development build. Any warning in the console fails the check.
//
//   npm run check:frameworks     (APPS=vue,svelte,angular by default; BROWSERS and SHOTS as in check:react)

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { axe, finish, inBrowsers, install, says, serve, shots, until } from './app-check.ts';
import type { Check } from './app-check.ts';

const apps = (process.env.APPS ?? 'vue,svelte,angular').split(',').map((s) => s.trim()).filter(Boolean);

/** Installs the packed packages into a copy of the example and builds it twice: into dist/ and dist-dev/. */
function buildApp(name: string): string {
  const { app, run } = install(name, ['core', 'dom', name]);
  const env = { NG_CLI_ANALYTICS: 'false' };
  run(['run', 'build'], env);
  if (name === 'angular') run(['exec', '--', 'ng', 'build', '--configuration', 'development'], env);
  else run(['exec', '--', 'vite', 'build', '--mode', 'development', '--outDir', 'dist-dev', '--minify', 'false'], { NODE_ENV: 'development' });
  return app;
}

async function use(name: string, page: Page, check: Check, label: string): Promise<void> {
  // Rows from the app's state, with its own content in the cells.
  const first = '#in-page tbody tr[data-pg-id]';
  await page.waitForSelector(first);
  check((await page.locator('#in-page table').count()) === 1, 'the table is drawn once');
  check((await page.locator(first).count()) === 10, 'with ten rows');
  check((await page.textContent('#in-page caption'))?.trim() === 'Orders (60)', 'and its caption');
  check((await page.locator('#in-page tbody .badge').count()) === 10, 'the app\'s content is in every cell of its column');
  await page.click('#in-page th[data-pg-col="no"] button');
  check(await until(page, () => document.querySelector('#in-page tbody th')?.textContent?.startsWith('A-1001') === true), 'a header sorts');
  check((await page.locator('#in-page tbody .badge').count()) === 10, 'with the app\'s content in the new rows');
  check((await page.locator('#in-page tbody tr').first().locator('.badge').textContent())?.trim() === 'new', 'the first order is new');
  await page.click('#in-page input[aria-label="Select A-1002"]');
  await page.focus('#in-page input[type="search"]');
  await page.keyboard.type('A-100');
  check(await until(page, () => document.querySelectorAll('#in-page tbody tr[data-pg-id]').length === 9), 'the search box searches');
  await page.click('#in-page button:has-text("Pack A-1001")');
  check(await says(page, '#in-page tbody tr:first-child .badge', 'packed'), 'a button in a cell changes the state, and the table shows it');
  check((await page.inputValue('#in-page input[type="search"]')) === 'A-100' && (await page.isChecked('#in-page input[aria-label="Select A-1002"]')), 'with the search and the selection kept');
  check((await page.textContent('#in-page output'))?.trim() === '', 'a button in a cell does not open the row');
  await page.click('#in-page .pg-open:has-text("A-1003")');
  check(await says(page, '#in-page output', 'You opened A-1003'), 'the row\'s own button does');

  // Editing a cell: the save function writes it into the app's state.
  await page.click('#in-page [data-pg-key="edit:customer:A-1002"]');
  await page.fill('#in-page [data-pg-key="editor-input"]', 'Zulfa Rahman');
  await page.press('#in-page [data-pg-key="editor-input"]', 'Enter');
  check(await says(page, '#in-page tr[data-pg-id="A-1002"]', 'Zulfa Rahman'), 'an edit is saved and shown');
  check(await until(page, () => document.querySelector('#in-page [data-pg-key="editor-input"]') === null), 'and the editor closes');

  await page.focus('#in-page input[type="search"]');
  await page.evaluate(() => (Array.from(document.querySelectorAll('#in-page button')).find((b) => b.textContent?.trim() === 'Add an order') as HTMLElement).click());
  check(await says(page, '#in-page caption', 'Orders (61)'), 'a new caption is written in place');
  check(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.type === 'search'), 'without moving the focus');
  check(await says(page, '#in-page tr[data-pg-id="A-1002"]', 'Zulfa Rahman'), 'and the edit stays');
  await page.evaluate(() => {
    const s = document.querySelector('#locale') as HTMLSelectElement;
    s.value = 'id';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    s.dispatchEvent(new Event('input', { bubbles: true }));
  });
  check(await says(page, '#in-page label', 'Cari'), 'another language draws the table again');
  check((await page.inputValue('#in-page input[type="search"]')) === 'A-100' && (await page.locator(first).count()) === 9, 'with its state');
  check(await says(page, '#in-page tr[data-pg-id="A-1002"]', 'Zulfa Rahman'), 'and the edit');
  check(await until(page, () => (document.activeElement as HTMLInputElement | null)?.type === 'search'), 'and the focus');
  check((await page.locator('#in-page table').count()) === 1 && (await page.locator('#in-page tbody .badge').count()) === 9, 'and nothing of the old one left');
  await page.selectOption('#locale', 'en');

  // Rows from a server.
  const remote = '#from-server tbody tr[data-pg-id]';
  await page.waitForSelector(remote);
  const asked = async (): Promise<number> => Number(await page.textContent('#from-server p output'));
  const before = await asked();
  await page.click('#from-server button[aria-label="Next page"]');
  check(await says(page, '#from-server .pg-status', '11–20 of 60'), 'the next page comes from the server: ' + (await page.textContent('#from-server .pg-status')));
  check((await asked()) === before + 1, 'with one question: ' + before + ' then ' + (await asked()));
  check(await until(page, () => document.querySelectorAll('#from-server tbody .badge').length === 10), 'and the app\'s content in its cells');
  await page.locator('#from-server tbody input[type="checkbox"]').first().click();
  check(await says(page, '#from-server p button', 'Mark 1 as sent'), 'a button outside the table reads its selection');
  await page.click('#from-server p button');
  check(await until(page, () => document.querySelector('#from-server tbody tr .badge')?.textContent?.trim() === 'sent' && document.querySelector('#from-server p button')?.textContent?.trim() === 'Mark 0 as sent'), 'and a refresh shows what the server changed');

  // Your own markup.
  await page.fill('#own-markup input', 'ana');
  check(await until(page, () => document.querySelectorAll('#own-markup li').length === 4), 'own markup: a controlled search box works');
  await page.fill('#own-markup input', '');
  await page.click('#own-markup button:has-text("On")');
  check(await says(page, '#own-markup output', 'Page 2 of 5'), 'own markup: paging');

  await axe(page, check, label);
  const shot = name + '-' + label.replace(/\W+/g, '-');
  if (shots) await page.screenshot({ path: join(shots, shot + '.png'), fullPage: true });

  // Narrow: the same table as cards.
  await page.setViewportSize({ width: 390, height: 844 });
  check(await until(page, () => document.querySelector('#in-page [data-pg-layout]')?.getAttribute('data-pg-layout') === 'cards'), 'a phone gets cards');
  check(await until(page, () => document.querySelectorAll('#in-page .pg-cards li').length === 9 && document.querySelectorAll('#in-page .pg-cards .badge').length === 9), 'with the app\'s content in them');
  await page.waitForSelector('#from-server .pg-cards li');
  await page.click('#from-server .pg-more');
  const cards = await page.locator('#from-server .pg-cards li').count();
  check(await until(page, (n) => document.querySelectorAll('#from-server .pg-cards li').length > Number(n), String(cards)), 'Show more adds the next page');
  await page.emulateMedia({ colorScheme: 'dark' });
  await axe(page, check, label + ', cards, dark');
  if (shots) await page.screenshot({ path: join(shots, shot + '-cards.png'), fullPage: true });
}

for (const name of apps) {
  console.log('\n== ' + name);
  const app = buildApp(name);
  const live = await serve(join(app, 'dist'));
  const dev = await serve(join(app, 'dist-dev'));
  try {
    await inBrowsers(
      [
        { label: name + ' development build', url: dev.url },
        { label: name + ' production build', url: live.url },
      ],
      (page, check, label) => use(name, page, check, label),
    );
  } finally {
    live.close();
    dev.close();
    rmSync(app, { recursive: true, force: true });
  }
}
finish();
