# @plaidgrid/angular

plaidgrid in Angular 21 and newer: `<plaid-table>`, the web table of `@plaidgrid/dom` as a standalone component. MIT, like the rest of [plaidgrid](https://github.com/Rafli1709/plaidgrid).

Not on npm yet: it comes with the next release, as `npm install @plaidgrid/angular` (it brings `@plaidgrid/core` and `@plaidgrid/dom`; Angular comes from your app). Add `node_modules/@plaidgrid/dom/plaidgrid.css` to the `styles` in `angular.json`.

```ts
import { Component } from '@angular/core';
import { PlaidCell, PlaidTable } from '@plaidgrid/angular';

@Component({
  selector: 'app-invoices',
  imports: [PlaidTable, PlaidCell],
  template: `
    <plaid-table [spec]="spec" [rows]="invoices" caption="Invoices" selectable (rowActivate)="open($event.id)">
      <ng-template plaidCell="status" let-cell="cell"><app-badge [status]="cell.text" /></ng-template>
    </plaid-table>
  `,
})
export class Invoices {
  // ...
}
```

For rows from a server, give `[load]` instead of `[rows]`. Write `load`, `save` and `canEdit` as arrow function properties, so that `this` in them stays your component.

The whole guide is in [`docs/frameworks.md`](https://github.com/Rafli1709/plaidgrid/blob/main/docs/frameworks.md).

## How it works

The component gives an element to `mount()` of `@plaidgrid/dom`, which draws the table and keeps it in step with the core. Your `ng-template`s are drawn as embedded views and moved into the cells, so they stay ordinary Angular content with its change detection, zoneless or not. There is one implementation of the markup, the keyboard and the ARIA, and nothing here to keep equal to it.

- A new array of rows with a changed row in it shows in the table, with the search, sort, page and selection kept. After changing a row in place, call `getTable().refresh()`.
- A server's rows are asked for once the table is in the browser, so a server render asks nothing.

The package is compiled ahead with Angular's "partial" compilation, so your app's Angular (21 or newer) finishes it.

## Tests

`npm test` runs the component in happy-dom, compiling its templates as they run.
