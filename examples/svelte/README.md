# plaidgrid in Svelte: an example app

Three tables in one Vite app: rows from Svelte state (with your own cells and editing), rows from a server one page at a time, and markup that is all yours. To run it, from the root of this repository:

```sh
npm ci
npm run pack:app -- examples/svelte
cd examples/svelte
npm install
npm run dev
```

The packages come from files in `vendor/`, so the app runs what is in this repository. See [`packages/svelte`](../../packages/svelte/README.md).
