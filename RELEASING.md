# Releasing plaidgrid

The repository is private and nothing is published yet. The steps marked **(once)** happen only for the first public release.

## 1. Before going public (once)

- [ ] Decide where the project lives: this repository under its owner's account, or a `plaidgrid` GitHub organization. If it moves, change every `github.com/Rafli1709/plaidgrid` link (`git grep -n Rafli1709/plaidgrid`) in the package files, docs and changelog.
- [ ] Make the repository public: Settings > General > Danger Zone > Change visibility. The full history becomes public too. It was checked on 2026-12-22: no secrets or private material; one early commit holds a compiled Python cache file (`spec/tools/__pycache__/`, removed later) that contains only a build folder path.
- [ ] Turn on private vulnerability reporting (Settings > Security), which `SECURITY.md` points to, and keep Issues on.
- [ ] Docs site: Settings > Pages > Build and deployment > Source: "GitHub Actions", then Actions > "docs site" > Run workflow. It builds `docs/` and the demo playground (`.github/workflows/pages.yml`). Pages on a private repository needs a paid GitHub plan; on a public one it is free.
- [ ] npm: an npm account with two-factor sign-in, and an npm organization named `plaidgrid`, which owns the `@plaidgrid` scope. Check that the scope is still free first.
- [ ] Packagist: an account on packagist.org, and a public read-only repository for the PHP package, for example `plaidgrid-php` (step 4).
- [ ] Remove `"private": true` from `packages/core/package.json`, `packages/dom/package.json` and `packages/server/package.json`. It is there so nothing can be published by accident.

## 2. Prepare the version

- [ ] Pick the version: a patch (0.1.1) for fixes, a minor (0.2.0) for anything else while at 0.x.
- [ ] Set it in the three `package.json` files, in the `@plaidgrid/core` dependency of dom and server (`^X.Y.Z`), and in the three `packages/*` entries of `package-lock.json` (or run `npm install` once).
- [ ] Move the "Unreleased" notes in `CHANGELOG.md` under a new heading with the version and date, and update the links at the bottom.
- [ ] Update the "Version" line at the top of each package README and in `docs/index.md`.
- [ ] `npm ci && npm run check && npm run test:php` pass, and CI is green on main (all jobs, including databases and browser).
- [ ] Look at what each npm package would ship: `npm pack --dry-run --workspace packages/core` (and dom, server). It should list `dist/`, `src/`, `README.md`, `LICENSE` and, for dom, `plaidgrid.css`.

## 3. Tag

```sh
git pull --rebase
git commit -am "Release X.Y.Z"
git tag -a vX.Y.Z -m "plaidgrid X.Y.Z"
git push origin main vX.Y.Z
```

## 4. Publish (needs the owner's go-ahead each time)

npm, the core first, because dom and server depend on it:

```sh
npm publish --workspace packages/core
npm publish --workspace packages/dom
npm publish --workspace packages/server
```

`prepack` builds `dist/` for each. Each package has `publishConfig.access: public`, which a scoped package needs.

Packagist reads a `composer.json` at the root of a repository, so the PHP package goes out as a split of `packages/php`:

```sh
git subtree split --prefix=packages/php -b php-split
git push git@github.com:OWNER/plaidgrid-php.git php-split:main
git tag -a php-vX.Y.Z php-split -m "plaidgrid PHP X.Y.Z"
git push git@github.com:OWNER/plaidgrid-php.git php-vX.Y.Z:refs/tags/vX.Y.Z
```

The first time, submit that repository on packagist.org and turn on its GitHub hook, so later tags show up by themselves. `packages/php/.gitattributes` keeps the tests out of what Composer downloads.

## 5. After

- [ ] A GitHub release from the tag, with the changelog section as its notes.
- [ ] Check from a clean folder: `npm install @plaidgrid/dom @plaidgrid/server` and `composer require plaidgrid/plaidgrid:^X.Y`, then the quick start in the README.
- [ ] Run the "docs site" workflow again so the docs and playground match the release.

## The road to 1.0.0

Versions stay at 0.x until the React wrapper (`@plaidgrid/react`) is built and plaidgrid has been tried in one real page. Then 1.0.0 promises that the API and the format v1 stay stable until 2.0.
