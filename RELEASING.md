# Releasing plaidgrid

The steps marked **(once)** happen only for the first public release. The project stays at `github.com/Rafli1709/plaidgrid`.

## 1. Before the first release (once)

Accounts, by the owner:

- [ ] npm: an account on npmjs.com with a verified email and two-factor sign-in (a security key; Windows Hello works).
- [ ] npm: the organization `plaidgrid`, which owns the `@plaidgrid` scope (Profile picture > Add an Organization, free plan for public packages). The scope is already registered: check it is yours with `npm login` and then `npm org ls plaidgrid`. **If it is not yours, do not publish or share any page that says `npm install @plaidgrid/...`**: rename the packages first (`git grep -l "@plaidgrid/"`), since whoever owns the scope could publish anything under those names.
- [ ] Packagist: sign in at packagist.org with "Log in with GitHub" and let it use the GitHub hook.

Repository, once the npm name is confirmed:

- [ ] Make it public (Settings > General > Danger Zone > Change visibility). The full history becomes public too. It was checked on 2026-12-22: no secrets or private material; one early commit holds a compiled Python cache file (`spec/tools/__pycache__/`, removed later) that contains only a build folder path.
- [ ] Turn on private vulnerability reporting (Settings > Security), which `SECURITY.md` points to, and keep Issues on.
- [ ] Docs site: Settings > Pages > Build and deployment > Source: "GitHub Actions", then Actions > "docs site" > Run workflow. It publishes `docs/` with the examples and the demo (`.github/workflows/pages.yml`). Pages on a private repository needs a paid GitHub plan; on a public one it is free.

## 2. Prepare the version

- [ ] Pick the version: a patch (0.1.1) for fixes, a minor (0.2.0) for anything else while at 0.x.
- [ ] Set it in the seven `packages/*/package.json` files, in the `@plaidgrid/core` dependency of dom, server, react, vue, svelte and angular and the `@plaidgrid/dom` dependency of react, vue, svelte and angular (`^X.Y.Z`), in `examples/{react,vue,svelte,angular}/package.json`, and in the `packages/*` entries of `package-lock.json` (or run `npm install` once).
- [ ] Move the "Unreleased" notes in `CHANGELOG.md` under a new heading with the version and date, and update the links at the bottom.
- [ ] Update the "Version" line at the top of each package README (the first release of a new package replaces its "Not on npm yet" line), the status lines of `README.md` and `docs/index.md`, and the "not released yet" words there.
- [ ] For a new minor version, change the `@0.X` of the CDN links under `docs/` (search for `cdn.jsdelivr.net`).
- [ ] `npm ci && npm run check && npm run test:php` pass, and CI is green on main (all jobs, including databases, browser, docs, react and frameworks).
- [ ] Look at what each npm package would ship: `npm pack --dry-run --workspace packages/core` (and dom, server, react, vue, svelte, angular). It should list `dist/`, `src/`, `README.md`, `LICENSE` and, for dom, `plaidgrid.css`.
- [ ] When Vue, Svelte, Angular or React has a new major, check the peer range in that package's `package.json` against it.

## 3. Tag

```sh
git pull --rebase
git commit -am "Release X.Y.Z"
git tag -a vX.Y.Z -m "plaidgrid X.Y.Z"
git push origin main vX.Y.Z
```

## 4. Publish (needs the owner's go-ahead each time)

npm, from a terminal you can type in (it asks for the second factor in the browser), after `npm login` and `npm ci`. The core first, then dom, because the others depend on them:

```sh
npm publish --workspace packages/core
npm publish --workspace packages/dom
npm publish --workspace packages/server
npm publish --workspace packages/react
npm publish --workspace packages/vue
npm publish --workspace packages/svelte
npm publish --workspace packages/angular
```

`prepack` builds `dist/` for each. Each package has `publishConfig.access: public`, which a scoped package needs.

Packagist reads a `composer.json` at the root of a repository, so the PHP package goes out as a split of `packages/php`:

```sh
git subtree split --prefix=packages/php -b php-split
git push https://github.com/Rafli1709/plaidgrid-php.git php-split:main
git tag -a php-vX.Y.Z php-split -m "plaidgrid PHP X.Y.Z"
git push https://github.com/Rafli1709/plaidgrid-php.git php-vX.Y.Z:refs/tags/vX.Y.Z
```

The first time, make `plaidgrid-php` a public repository, then submit its URL at packagist.org/packages/submit. Signed in with GitHub, Packagist sets up its hook, so later tags show up by themselves. `packages/php/.gitattributes` keeps the tests out of what Composer downloads.

## 5. The Android packages on Maven Central (needs the owner's go-ahead each time)

`plaidgrid-core` and `plaidgrid-compose` have a version of their own, and go out only when they changed. A version on Maven Central can never be changed or removed. The rules are at [central.sonatype.org](https://central.sonatype.org/publish/requirements/).

**(once)**, by the owner:

- [ ] Sign in at [central.sonatype.com](https://central.sonatype.com) with GitHub. Under "View Namespaces", `io.github.rafli1709` should be there and verified; that covers `io.github.rafli1709.plaidgrid`.
- [ ] Make a signing key in Git Bash, which brings `gpg`: `gpg --quick-gen-key "Rafli1709 <an address>" ed25519 sign 3y`. Everyone can see the name and the address; GitHub's `users.noreply.github.com` address will do. Choose a passphrase and keep it in a password manager.
- [ ] Publish the key's public half: `gpg --list-keys` shows its long number, then `gpg --keyserver keyserver.ubuntu.com --send-keys NUMBER`.
- [ ] Keep a copy of the secret key off this computer: `gpg --export-secret-keys --armor NUMBER > plaidgrid-key.asc`. Never put it in the repository.

Each release:

- [ ] Set the version in `packages/kotlin/build.gradle.kts`, and in the two places that name it: `packages/kotlin/README.md` and `examples/android/app/build.gradle.kts`. The first release also replaces "Nothing is on Maven Central yet" in that README with the plain dependency line.
- [ ] The `kotlin` checks are green on main, and the example app was tried on a real phone.
- [ ] Make the zip, in Git Bash. A window named Pinentry asks for the key's passphrase; `clean` makes sure no older signature is used again:

```sh
cd packages/kotlin
./gradlew clean centralBundle -Psigning.gnupg.executable="C:/Program Files/Git/usr/bin/gpg.exe"
```

- [ ] At central.sonatype.com: Publish > Publish Component, name it `plaidgrid-kotlin X.Y.Z`, and choose `packages/kotlin/build/distributions/plaidgrid-kotlin-X.Y.Z-central.zip`. The site checks it first. If it names a problem, press Drop: nothing is public yet.
- [ ] Press Publish. **This cannot be undone.** It can take a while before apps can find it.
- [ ] Tag it: `git tag -a kotlin-vX.Y.Z -m "plaidgrid for Kotlin X.Y.Z"`, and push the tag.
- [ ] Try it: in a copy of `examples/android` outside this repository, take out the `includeBuild` line and run `./gradlew assembleDebug`.

## 6. After

- [ ] A GitHub release from the tag, with the changelog section as its notes.
- [ ] Check from a clean folder: `npm install @plaidgrid/dom @plaidgrid/server @plaidgrid/react react react-dom` and `composer require plaidgrid/plaidgrid:^X.Y`, then the quick start in the README; and one of `@plaidgrid/vue`, `@plaidgrid/svelte` or `@plaidgrid/angular` in a new app of its framework.
- [ ] Run the "docs site" workflow again so the docs and playground match the release.

## The road to 1.0.0

Versions stay at 0.x until plaidgrid, with its React package, has been tried in one real page. Then 1.0.0 promises that the API and the format v1 stay stable until 2.0.
