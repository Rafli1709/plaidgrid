// SPDX-License-Identifier: MIT
// The script of the PHP demo's /enhanced page (`npm run demo:php`): enhance() takes over the table PHP printed. The <table>
// carries data-pg-src, data-pg-total and data-pg-query (the PHP adapter's enhanceAttributes()), so sorting, search, filters,
// paging and Show more ask /api/invoices for JSON, and the printed page is shown without asking for it again. The printed
// search form and pager carry data-pg-for="invoices", so the web table takes their place too.

import { enhance } from '@plaidgrid/dom';
import { invoicesSpec } from './invoices.ts';

const STATUS: Record<string, string> = { draft: 'Draft', sent: 'Sent', paid: 'Paid', late: 'Late' };

function badge(value: unknown): HTMLElement {
  const b = document.createElement('span');
  b.className = 'badge badge-' + String(value);
  b.textContent = STATUS[String(value)] ?? String(value);
  return b;
}

const printed = document.getElementById('invoices') as HTMLTableElement;
enhance(printed, {
  spec: invoicesSpec,
  caption: 'Invoices', // the printed caption also says which rows are shown, which the web table's status line does itself
  locale: 'en-US',
  syncUrl: true,
  valueLabels: { status: STATUS },
  // later pages come as JSON, so the badge PHP printed is drawn again for every row
  render: { status: (cell) => badge(cell.value) },
  cardHeading: 2,
});
