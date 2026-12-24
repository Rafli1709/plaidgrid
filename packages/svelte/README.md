# @plaidgrid/svelte

plaidgrid in Svelte: `<PlaidTable>`, the web table of `@plaidgrid/dom` as a Svelte 5 component, `use:plaidTable` to draw it into an element of your own, and `createPlaidTable()`, the headless core as a store. The component needs Svelte 5.29 or newer. MIT, like the rest of [plaidgrid](https://github.com/Rafli1709/plaidgrid).

Not on npm yet: it comes with the next release, as `npm install @plaidgrid/svelte` (it brings `@plaidgrid/core` and `@plaidgrid/dom`; Svelte comes from your app).

```svelte
<script lang="ts">
  import { PlaidTable } from '@plaidgrid/svelte';
  import '@plaidgrid/dom/plaidgrid.css';
</script>

<!-- spec is the table definition; rows may be $state. For a server, load={(query, signal) => ...} -->
<PlaidTable {spec} rows={invoices} caption="Invoices" selectable onrowactivate={(row) => open(row.id)}>
  {#snippet cell_status({ cell })}<Badge status={cell.text} />{/snippet}
</PlaidTable>
```

The whole guide is in [`docs/frameworks.md`](https://github.com/Rafli1709/plaidgrid/blob/main/docs/frameworks.md).

## How it works

The component gives an element to `mount()` of `@plaidgrid/dom`, which draws the table and keeps it in step with the core. Your `cell_<column>` snippets are moved into the cells they belong to, so they stay ordinary Svelte content. There is one implementation of the markup, the keyboard and the ARIA, and nothing here to keep equal to it.

- A new array of rows, or a value changed inside a `$state` row, shows in the table with the search, sort, page and selection kept.
- During a server render nothing is asked of your `load`.
- `use:plaidTable` and `createPlaidTable()` are plain JavaScript and do not need Svelte 5 runes. Svelte 5.32 and newer can also write `{@attach fromAction(plaidTable, () => options)}` with `fromAction` of `svelte/attachments`.

## Tests

`npm test` compiles the component and runs it in happy-dom.
