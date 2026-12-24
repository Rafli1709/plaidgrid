# @plaidgrid/react

plaidgrid in React 18 and 19: `<PlaidTable>`, the web table of `@plaidgrid/dom` as a component, and `usePlaidTable()`, the headless core as a hook. MIT, like the rest of [plaidgrid](https://github.com/Rafli1709/plaidgrid).

Version 0.3.0. Install with `npm install @plaidgrid/react` (it brings `@plaidgrid/core` and `@plaidgrid/dom`; React 18 or 19 comes from your app).

```tsx
import { PlaidTable } from '@plaidgrid/react';
import '@plaidgrid/dom/plaidgrid.css';

<PlaidTable
  spec={spec}                                    // the table definition, plain JSON
  rows={invoices}                                // or load={(query, signal) => ...} for a server
  caption="Invoices"
  render={{ status: (cell) => <Badge>{cell.text}</Badge> }}
  onRowActivate={(row) => open(row.id)}
/>
```

Cells of `editable` columns can be changed: give `save` to store them (see the guide).

The whole guide is in [`docs/react.md`](https://github.com/Rafli1709/plaidgrid/blob/main/docs/react.md): rows from state and from a server, a table read from outside, your own markup, and how to try changes from the repository before they are released.

## How it works

The component gives an element to `mount()` of `@plaidgrid/dom`, which draws the table and keeps it in step with the core. React content for cells goes in through portals. So there is one implementation of the markup, the keyboard and the ARIA, and nothing here to keep equal to it; the package is about 3 kB gzipped on top.

- The core table lives in the component's state. New rows, options and functions reach it without a new table; a new definition or locale makes one and carries the state and the selection over.
- A server's rows are asked for once the component is on the page, not while React renders, so StrictMode, a render thrown away and a server ask nothing twice.
- Cells drawn with `render` appear in the same frame as the rest of the row.

## Tests

`npm test` runs the unit tests in happy-dom, in StrictMode where it matters, on React 19; CI runs them on React 18 too. `npm run check:react` packs the packages as npm would ship them, installs them into a copy of `examples/react`, type-checks and builds it with the app's own tools, and uses it in Chromium, Firefox and WebKit, in a production and a development build, with axe checks, where a single React warning fails the check.
