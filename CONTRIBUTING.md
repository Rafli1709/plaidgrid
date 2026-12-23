# Contributing to plaidgrid

Thank you for helping. Bug reports, test cases, docs fixes and code are all welcome.

## Reporting a bug

Open an issue with the table definition (or the smallest one that shows the problem), the query or steps, what you expected and what happened. If the bug is about which rows show, a failing case in the shape of `spec/cases/*.json` is the best report.

For a security problem, please do not open a public issue: see [`SECURITY.md`](SECURITY.md).

## Changing code

1. `npm ci`, then `npm run check` and `npm run test:php` should pass before you start (see the README for what each needs).
2. If a change touches what rows a query gives, it starts in `spec/`: add or change the case inputs in `spec/tools/make_cases.py`, let `spec/tools/reference.py` work out the answers (`node scripts/run-python.ts -I spec/tools/make_cases.py`), and never edit an `expect` by hand. The core, the Node adapter and the PHP adapter must then all pass.
3. Keep the rules the packages already follow: no runtime dependencies in the core, no `innerHTML` or HTML strings in the web table, every SQL value as a bound parameter, and `// SPDX-License-Identifier: MIT` at the top of each source file.
4. Add tests next to the change, and a line under "Unreleased" in `CHANGELOG.md`.
5. Open a pull request with what was broken or missing before, what works after, and how you checked it.

## License of contributions

By sending a contribution, you agree that it is licensed under the MIT license, like the rest of the project, and that the project's owner may also license it under other terms in the future. You keep the copyright in your own work.
