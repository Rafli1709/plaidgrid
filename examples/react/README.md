# plaidgrid in React: an example app

Three tables in one Vite app: rows from React state, rows from a server one page at a time, and markup that is all yours. To run it, from the root of this repository:

```sh
npm ci
npm run pack:app -- examples/react
cd examples/react
npm install
npm run dev
```

The packages come from files in `vendor/`, so the app runs what is in this repository. See [`packages/react`](../../packages/react/README.md).
