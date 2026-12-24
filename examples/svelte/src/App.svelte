<!-- SPDX-License-Identifier: MIT -->
<!-- Three ways to use plaidgrid in Svelte: the ready-made table with rows from your state, the same with a server behind it, and
     markup that is all yours. -->
<script lang="ts">
  import { createPlaidTable, PlaidTable } from '@plaidgrid/svelte';
  import type { CellView, Change, RowView } from '@plaidgrid/core';
  import { makeOrders, ordersSpec, standInServer } from './data.ts';
  import type { Order } from './data.ts';

  let locale = $state<'en' | 'id'>('en');
  const intl = $derived(locale === 'id' ? 'id-ID' : 'en-US');

  // Rows from Svelte state: change them, and the table keeps its search, sort, page and selection.
  let orders = $state<Order[]>(makeOrders());
  let opened = $state('');
  function add(): void {
    orders.unshift({ no: 'A-' + (1001 + orders.length), customer: 'Hana Kusuma', status: 'new', ordered: '2026-12-24', total: '99000' });
  }
  function pack(order: Order): void {
    order.status = 'packed';
  }
  // an edit in the table: here the row in the page is all there is to change
  function save(change: Change<Order>): void {
    Object.assign(change.row, change.changes);
  }
  function open(row: RowView<Order>): void {
    opened = row.id;
  }

  // One page at a time from a server.
  const server = standInServer(makeOrders());
  let asked = $state(0);
  function load(query: string, signal?: AbortSignal) {
    const answer = server.load(query, signal);
    asked = server.asked.length;
    return answer;
  }
  const fromServer = createPlaidTable<Order>({ spec: ordersSpec, load, locale: 'en-US' });
  const picked = $derived($fromServer.selection.count);
  function send(): void {
    for (const no of fromServer.table.getSelection().ids) server.send(no);
    fromServer.table.clearSelection();
    fromServer.table.refresh();
  }

  // No web table: the store, and your own list.
  const own = createPlaidTable<Order>({ spec: { ...ordersSpec, paging: { size: 5 } }, rows: makeOrders(24), locale: 'en-US' });
</script>

<p>
  <label>
    Language of the tables
    <select id="locale" bind:value={locale}>
      <option value="en">English</option>
      <option value="id">Bahasa Indonesia</option>
    </select>
  </label>
</p>

<section id="in-page">
  <h3>Rows from your state</h3>
  <p>
    <button type="button" onclick={add}>Add an order</button>
    <output>{opened && 'You opened ' + opened}</output>
  </p>
  <PlaidTable spec={ordersSpec} rows={orders} caption={'Orders (' + orders.length + ')'} locale={intl} messages={locale} {save} selectable onrowactivate={open}>
    {#snippet cell_status({ cell, row }: { cell: CellView; row: Order })}
      <span class={['badge', cell.text]}>{cell.text}</span>
      {#if cell.text === 'new'}<button type="button" onclick={() => pack(row)}>Pack {row.no}</button>{/if}
    {/snippet}
  </PlaidTable>
</section>

<section id="from-server">
  <h3>Rows from a server</h3>
  <p>
    <button type="button" disabled={picked === 0 || $fromServer.status === 'loading'} onclick={send}>Mark {picked} as sent</button>
    The server was asked <output>{asked}</output> times.
  </p>
  <PlaidTable table={fromServer.table} caption="Orders on the server" messages={locale} selectable>
    {#snippet cell_status({ cell }: { cell: CellView })}
      <span class={['badge', cell.text]}>{cell.text}</span>
    {/snippet}
  </PlaidTable>
</section>

<section id="own-markup">
  <h3>Your own markup</h3>
  <p>
    <label>Search <input type="search" value={$own.search} oninput={(e) => own.table.setSearch(e.currentTarget.value)} /></label>
    <button type="button" onclick={() => own.table.sortBy('total')}>Sort by total</button>
  </p>
  <ul>
    {#each $own.rows as row (row.id)}
      <li>{row.cells.map((c) => c.text).join(' · ')}</li>
    {/each}
  </ul>
  <p>
    <button type="button" disabled={$own.page === 1} onclick={() => own.table.goToPage($own.page - 1)}>Back</button>
    <output>Page {$own.page} of {$own.pages}</output>
    <button type="button" disabled={$own.page === $own.pages} onclick={() => own.table.goToPage($own.page + 1)}>On</button>
  </p>
</section>
