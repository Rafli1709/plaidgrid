# @plaidgrid/vue

plaidgrid in Vue 3.4 and newer: `<PlaidTable>`, the web table of `@plaidgrid/dom` as a component, and `usePlaidTable()`, the headless core as a composable. MIT, like the rest of [plaidgrid](https://github.com/Rafli1709/plaidgrid).

Not on npm yet: it comes with the next release, as `npm install @plaidgrid/vue` (it brings `@plaidgrid/core` and `@plaidgrid/dom`; Vue comes from your app).

```vue
<script setup lang="ts">
import { PlaidTable } from '@plaidgrid/vue';
import '@plaidgrid/dom/plaidgrid.css';
</script>

<template>
  <!-- spec is the table definition; rows may be a ref or a reactive array. For a server, :load="(query, signal) => ..." -->
  <PlaidTable :spec="spec" :rows="invoices" caption="Invoices" selectable @row-activate="(row) => open(row.id)">
    <template #cell-status="{ cell }"><Badge :status="cell.text" /></template>
  </PlaidTable>
</template>
```

The whole guide is in [`docs/frameworks.md`](https://github.com/Rafli1709/plaidgrid/blob/main/docs/frameworks.md).

## How it works

The component gives an element to `mount()` of `@plaidgrid/dom`, which draws the table and keeps it in step with the core. Your cell slots are sent into the cells with `Teleport`, so they are ordinary Vue content: they follow your state, and their events work. There is one implementation of the markup, the keyboard and the ARIA, and nothing here to keep equal to it.

- A changed value or an added row in reactive rows shows in the table, with the search, sort, page and selection kept.
- A server's rows are asked for once the component is on the page, so a server render asks nothing.

## Tests

`npm test` runs the component's tests in happy-dom.
