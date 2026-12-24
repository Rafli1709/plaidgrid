<!-- SPDX-License-Identifier: MIT -->
<!-- Three ways to use plaidgrid in Vue: the ready-made table with rows from your state, the same with a server behind it, and
     markup that is all yours. -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import { PlaidTable, usePlaidTable } from '@plaidgrid/vue';
import type { Change, RowView } from '@plaidgrid/core';
import { makeOrders, ordersSpec, standInServer } from './data.ts';
import type { Order } from './data.ts';

const locale = ref<'en' | 'id'>('en');
const intl = computed(() => (locale.value === 'id' ? 'id-ID' : 'en-US'));

// Rows from Vue state: change them, and the table keeps its search, sort, page and selection.
const orders = ref<Order[]>(makeOrders());
const opened = ref('');
function add(): void {
  orders.value.unshift({ no: 'A-' + (1001 + orders.value.length), customer: 'Hana Kusuma', status: 'new', ordered: '2026-12-24', total: '99000' });
}
function pack(order: Order): void {
  order.status = 'packed';
}
// an edit in the table: here the row in the page is all there is to change
function save(change: Change<Order>): void {
  Object.assign(change.row, change.changes);
}
function open(row: RowView<Order>): void {
  opened.value = row.id;
}

// One page at a time from a server.
const server = standInServer(makeOrders());
const asked = ref(0);
function load(query: string, signal?: AbortSignal) {
  const answer = server.load(query, signal);
  asked.value = server.asked.length;
  return answer;
}
const fromServer = usePlaidTable<Order>({ spec: ordersSpec, load, locale: 'en-US' });
const picked = computed(() => fromServer.view.value.selection.count);
function send(): void {
  for (const no of fromServer.table.getSelection().ids) server.send(no);
  fromServer.table.clearSelection();
  fromServer.table.refresh();
}

// No web table: the composable, and your own list.
const own = usePlaidTable<Order>({ spec: { ...ordersSpec, paging: { size: 5 } }, rows: makeOrders(24), locale: 'en-US' });
</script>

<template>
  <p>
    <label>
      Language of the tables
      <select id="locale" v-model="locale">
        <option value="en">English</option>
        <option value="id">Bahasa Indonesia</option>
      </select>
    </label>
  </p>

  <section id="in-page">
    <h3>Rows from your state</h3>
    <p>
      <button type="button" @click="add">Add an order</button>
      <output>{{ opened && 'You opened ' + opened }}</output>
    </p>
    <PlaidTable
      :spec="ordersSpec"
      :rows="orders"
      :caption="'Orders (' + orders.length + ')'"
      :locale="intl"
      :messages="locale"
      :save="save"
      selectable
      @row-activate="open"
    >
      <template #cell-status="{ cell, row }">
        <span :class="['badge', cell.text]">{{ cell.text }}</span>
        <button v-if="cell.text === 'new'" type="button" @click="pack(row)">Pack {{ row.no }}</button>
      </template>
    </PlaidTable>
  </section>

  <section id="from-server">
    <h3>Rows from a server</h3>
    <p>
      <button type="button" :disabled="picked === 0 || fromServer.view.value.status === 'loading'" @click="send">Mark {{ picked }} as sent</button>
      The server was asked <output>{{ asked }}</output> times.
    </p>
    <PlaidTable :table="fromServer.table" caption="Orders on the server" :messages="locale" selectable>
      <template #cell-status="{ cell }"><span :class="['badge', cell.text]">{{ cell.text }}</span></template>
    </PlaidTable>
  </section>

  <section id="own-markup">
    <h3>Your own markup</h3>
    <p>
      <label>Search <input type="search" :value="own.view.value.search" @input="own.table.setSearch(($event.target as HTMLInputElement).value)" /></label>
      <button type="button" @click="own.table.sortBy('total')">Sort by total</button>
    </p>
    <ul>
      <li v-for="row in own.view.value.rows" :key="row.id">{{ row.cells.map((c) => c.text).join(' · ') }}</li>
    </ul>
    <p>
      <button type="button" :disabled="own.view.value.page === 1" @click="own.table.goToPage(own.view.value.page - 1)">Back</button>
      <output>Page {{ own.view.value.page }} of {{ own.view.value.pages }}</output>
      <button type="button" :disabled="own.view.value.page === own.view.value.pages" @click="own.table.goToPage(own.view.value.page + 1)">On</button>
    </p>
  </section>
</template>
