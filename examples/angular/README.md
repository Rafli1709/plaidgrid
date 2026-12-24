# plaidgrid in Angular: an example app

Three tables in one Angular app: rows from a signal (with your own cells and editing), rows from a server one page at a time, and markup that is all yours. To run it, from the root of this repository:

```sh
npm ci
npm run pack:app -- examples/angular
cd examples/angular
npm install
npm run dev
```

The packages come from files in `vendor/`, so the app runs what is in this repository. See [`packages/angular`](../../packages/angular/README.md).
