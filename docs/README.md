# docs

The plaidgrid docs site, as Markdown that GitHub Pages can build with Jekyll: the manual in `manual/`, the reference pages here, and the sources of the live examples in `examples/`. `.github/workflows/pages.yml` publishes it with the examples at `/examples/` and the demo at `/playground/`; it runs only when started by hand, and Pages has to be turned on first. To read the pages here, open `index.md`.

- `npm run examples` builds the gallery and serves it on <http://localhost:5175>.
- `npm run check:docs` runs every example and the manual's programs in a browser (needs `npx playwright install chromium`; PHP for the PHP part).
- A new example is one `.html` file in `examples/`; copy the shape of another. A new manual page also goes into `_data/nav.yml`.
- Code blocks of the manual marked `<!-- file: name -->` are run by the check, and shown in the examples' server tabs.
