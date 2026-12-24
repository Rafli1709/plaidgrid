// SPDX-License-Identifier: MIT
// Three ways to use plaidgrid in React: the ready-made table with rows from your state, the same with a server behind it, and
// markup that is all yours.

import { useMemo, useState } from 'react';
import { PlaidTable, usePlaidTable } from '@plaidgrid/react';
import { makeOrders, ordersSpec, standInServer } from './data.ts';
import type { Order } from './data.ts';

export function App() {
  const [locale, setLocale] = useState<'en' | 'id'>('en');
  return (
    <>
      <p>
        <label>
          Language of the tables{' '}
          <select id="locale" value={locale} onChange={(e) => setLocale(e.target.value as 'en' | 'id')}>
            <option value="en">English</option>
            <option value="id">Bahasa Indonesia</option>
          </select>
        </label>
      </p>
      <InThePage locale={locale} />
      <FromAServer locale={locale} />
      <OwnMarkup />
    </>
  );
}

function Badge({ status }: { status: string }) {
  return <span className={'badge ' + status}>{status}</span>;
}

/** Rows from React state: change them, and the table keeps its search, sort, page and selection. */
function InThePage({ locale }: { locale: 'en' | 'id' }) {
  const [orders, setOrders] = useState(() => makeOrders());
  const [opened, setOpened] = useState('');
  const pack = (no: string) => setOrders((all) => all.map((o) => (o.no === no ? { ...o, status: 'packed' } : o)));
  return (
    <section id="in-page">
      <h3>Rows from your state</h3>
      <p>
        <button type="button" onClick={() => setOrders((all) => [{ no: 'A-' + (1001 + all.length), customer: 'Hana Kusuma', status: 'new', ordered: '2026-12-24', total: '99000' }, ...all])}>
          Add an order
        </button>{' '}
        <output>{opened && 'You opened ' + opened}</output>
      </p>
      <PlaidTable<Order>
        spec={ordersSpec}
        rows={orders}
        caption={'Orders (' + orders.length + ')'}
        locale={locale === 'id' ? 'id-ID' : 'en-US'}
        messages={locale}
        render={{
          status: (cell, row) => (
            <>
              <Badge status={cell.text} /> {cell.text === 'new' && <button type="button" onClick={() => pack(row.no)}>Pack {row.no}</button>}
            </>
          ),
        }}
        onRowActivate={(row) => setOpened(row.id)}
      />
    </section>
  );
}

/** One page at a time from a server. */
function FromAServer({ locale }: { locale: 'en' | 'id' }) {
  const server = useMemo(() => standInServer(makeOrders()), []);
  const { table, view } = usePlaidTable<Order>({ spec: ordersSpec, load: server.load, locale: locale === 'id' ? 'id-ID' : 'en-US' });
  const { count } = view.selection;
  return (
    <section id="from-server">
      <h3>Rows from a server</h3>
      <p>
        <button
          type="button"
          disabled={count === 0 || view.status === 'loading'}
          onClick={() => {
            for (const no of table.getSelection().ids) server.send(no);
            table.clearSelection();
            table.refresh();
          }}
        >
          Mark {count} as sent
        </button>{' '}
        The server was asked <output>{server.asked.length}</output> times.
      </p>
      <PlaidTable table={table} caption="Orders on the server" messages={locale} render={{ status: (cell) => <Badge status={cell.text} /> }} />
    </section>
  );
}

/** No web table: the hook, and your own list. */
function OwnMarkup() {
  const orders = useMemo(() => makeOrders(24), []);
  const { table, view } = usePlaidTable<Order>({ spec: { ...ordersSpec, paging: { size: 5 } }, rows: orders, locale: 'en-US' });
  return (
    <section id="own-markup">
      <h3>Your own markup</h3>
      <p>
        <label>Search <input type="search" value={view.search} onChange={(e) => table.setSearch(e.target.value)} /></label>{' '}
        <button type="button" onClick={() => table.sortBy('total')}>Sort by total</button>
      </p>
      <ul>
        {view.rows.map((r) => (
          <li key={r.id}>{r.cells.map((c) => c.text).join(' · ')}</li>
        ))}
      </ul>
      <p>
        <button type="button" disabled={view.page === 1} onClick={() => table.goToPage(view.page - 1)}>Back</button>{' '}
        <output>Page {view.page} of {view.pages}</output>{' '}
        <button type="button" disabled={view.page === view.pages} onClick={() => table.goToPage(view.page + 1)}>On</button>
      </p>
    </section>
  );
}
