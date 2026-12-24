# plaidgrid in Vue: an example app

Three tables in one Vite app: rows from Vue state (with your own cells and editing), rows from a server one page at a time, and markup that is all yours. To run it, from the root of this repository:

```sh
npm ci
npm run pack:app -- examples/vue
cd examples/vue
npm install
npm run dev
```

The packages come from files in `vendor/`, so the app runs what is in this repository. See [`packages/vue`](../../packages/vue/README.md).
