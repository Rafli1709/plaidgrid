---
title: Vue, Svelte and Angular
---

# Vue, Svelte and Angular

The same [web table](web-table.md) as a component in Vue 3.4+, Svelte 5 and Angular 21+, since 0.3. Each package hands an element to `@plaidgrid/dom` and lets it draw, so the table, its cards, its keyboard and its ARIA are the same everywhere. Your own cell content is written the framework's way and stays part of it: it follows your state, and its events work. Every [option of `mount`](web-table.md#options-of-mountelement-table-options) is a property of the component, and a definition with [`editable`](definition.md#editing) columns can be edited with a `save` function.

## Vue

```sh
npm install @plaidgrid/vue
```

```vue
<script setup lang="ts">
import { PlaidTable } from '@plaidgrid/vue';
import '@plaidgrid/dom/plaidgrid.css';
import spec from './invoices.table.json';

const invoices = ref([...]); // a change to a row or a new row shows, with search, sort and page kept
</script>

<template>
  <PlaidTable :spec="spec" :rows="invoices" caption="Invoices" @row-activate="(row) => open(row.id)" @edit="(change) => log(change)">
    <template #cell-status="{ cell, row }"><Badge :late="row.late">{{ cell.text }}</Badge></template>
  </PlaidTable>
</template>
```

- **Rows from a server:** `:load="(query, signal) => fetch('/api/invoices?' + query, { signal }).then((r) => r.json())"` in place of `:rows`. It is asked once the component is on the page, so a server render asks nothing.
- **Cells:** a `#cell-<column id>` slot, given `{ cell, row }`.
- **A ref** on the component gives `table` (the core), `layout()` and `redraw()`.
- **Your own markup:** `const { table, view } = usePlaidTable({ spec, rows })` is the [core](core.md) as Vue state; `view.value` holds what to show. Pass `:table="table"` to `<PlaidTable>` to read or act on the table from outside it.

## Svelte

```sh
npm install @plaidgrid/svelte
```

The component needs Svelte 5.29 or newer.

```svelte
<script lang="ts">
  import { PlaidTable } from '@plaidgrid/svelte';
  import '@plaidgrid/dom/plaidgrid.css';
  import spec from './invoices.table.json';

  let invoices = $state([...]); // a changed row or a new array shows, with search, sort and page kept
</script>

<PlaidTable {spec} rows={invoices} caption="Invoices" onrowactivate={(row) => open(row.id)} onedit={(change) => log(change)}>
  {#snippet cell_status({ cell, row })}<Badge late={row.late}>{cell.text}</Badge>{/snippet}
</PlaidTable>
```

- **Rows from a server:** `load={(query, signal) => ...}` in place of `rows`; nothing is asked during a server render.
- **Cells:** a `cell_<column id>` snippet, given `{ cell, row }`; or `cells={{ status: snippet }}`.
- **`bind:this`** on the component gives `getTable()`, `getLayout()` and `redraw()`.
- **Without the component:** `<div use:plaidTable={{ spec, rows, caption: 'Invoices' }}></div>` draws the web table into your element. `createPlaidTable({ spec, rows })` is the core as a store for your own markup: `$invoices` is the view, `invoices.table` the table, and `invoices.setRows(rows)` gives it new rows.

## Angular

```sh
npm install @plaidgrid/angular
```

Add `node_modules/@plaidgrid/dom/plaidgrid.css` to the `styles` of `angular.json`.

```ts
import { Component, signal } from '@angular/core';
import { PlaidCell, PlaidTable } from '@plaidgrid/angular';

@Component({
  selector: 'app-invoices',
  imports: [PlaidTable, PlaidCell],
  template: `
    <plaid-table [spec]="spec" [rows]="invoices()" caption="Invoices" (rowActivate)="open($event.id)" (edit)="log($event)">
      <ng-template plaidCell="status" let-cell="cell" let-row="row"><app-badge [late]="row.late">{{ cell.text }}</app-badge></ng-template>
    </plaid-table>
  `,
})
export class Invoices {
  // ...
}
```

- **Rows** are followed as Angular follows inputs: give a new array with a changed row in it, and it shows, with search, sort and page kept. After changing a row in place, call `getTable().refresh()`.
- **Rows from a server:** `[load]` in place of `[rows]`, asked once the table is in the browser. Write `load`, `save` and `canEdit` as arrow function properties, so that `this` in them stays your component.
- **A template reference** (`<plaid-table #invoices …>`) gives `getTable()`, `getLayout()` and `redraw()`.
- **Your own table:** `[table]="table"` takes one made with `createTable()` of the core, to read or act on it from your component.

## In a page with no framework

[`<plaid-grid>`](web-table.md#the-plaid-grid-element) is the web table as a custom element.

## Trying changes that are not released yet

In a copy of the repository:

```sh
npm ci
npm run pack:app -- ../my-app vue     # or svelte, angular: the .tgz files go into ../my-app/vendor
```

Run the printed `npm install` line in the app. [`examples/vue`](https://github.com/Rafli1709/plaidgrid/tree/main/examples/vue), [`examples/svelte`](https://github.com/Rafli1709/plaidgrid/tree/main/examples/svelte) and [`examples/angular`](https://github.com/Rafli1709/plaidgrid/tree/main/examples/angular) are apps with all of the above.
