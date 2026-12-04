# Development

## Workflow

> When in doubt, reference the `scripts` in `package.json`.

To start development, simply run `npm install` (`npm i` for short). This will install and build the project.

To run Typescript in watch mode, run `npm run watch`.

If you have [Mise](https://mise.jdx.dev/) installed, your Node and NPM versions will be configured automatically for you.

## Testing

To run tests, run `npm test` (or `npm t` for short).

Arguments can be passed to the test command using the `--` like so: `npm t -- --watch` (this runs Jest in watch mode).
Similarly, you can run specific test files by name like so: `npm t -- ApolloServer.test.ts`.

Smoke tests run separately from Jest tests. They can be run with `npm run test:smoke`. Smoke tests exist to ensure the built tarballs work properly.

## Linting, Formatting, Spelling

ESLint can be run via `npm run lint`.
Prettier can be run via `npm run prettier-fix`.
Spell checking can be run via `npm run spell-check`. Words can be added to the dictionary: [`cspell-dict.txt`](./cspell-dict.txt) or ignored with the directive: `// cspell:ignore`.

All 3 of these tools have respective VSCode extensions which can be found here:
[ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint)
[Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)
[CSpell](https://marketplace.visualstudio.com/items?itemName=streetsidesoftware.code-spell-checker)

Code formatting and spelling are enforced in CI; status checks will fail if these commands fail.

## Publishing

This repository is published using [https://github.com/changesets/changesets](changesets). The CHANGELOG, GitHub releases, and npm publishes are all managed by changesets via [the GitHub workflow](./.github/workflows/release-pr.yml).

A "changeset" (created by running `npx changeset`) is committed to source control for each PR in order to inform the tool what type of changes were made (patch, minor, major) with an accompanying description. A changeset is _required_ for any PR touching files under `packages` in order to pass status checks. If your PR has no effective changes to any packages, you can run `npx changeset --empty` to create an empty changeset.

When at least one changeset exists, the workflow will open and update a release PR which consumes the changesets, updates package versions, and updates the CHANGELOG. When this PR is merged, the changes will be committed, the packages will be published, and a GitHub release will be created.

## Build System

`@apollo/server`, `@apollo/server-integration-testsuite` and `@apollo/server-plugin-response-cache` are published as ESM only; `@apollo/cache-control-types` and `@apollo/server-gateway-interface` are still dual-published (ESM and CJS) because CommonJS packages outside this repository depend on them. A few quirks to keep in mind while working in this project:

* Every package has a `tsconfig.json` (ESM), and the dual-published ones also have a `tsconfig.cjs.json` (CJS); `npm run compile` builds all of those (see `tsconfig.build.cjs.json`). The ESM-only packages are compiled as CJS only by `npm run check:commonjs` (see `commonjs-compat/`), which makes sure we could publish CommonJS again in a 6.x minor if we had to.
* Deep imports in the `@apollo/server` package must be listed within the `package.json` ["exports"](https://nodejs.org/api/packages.html#exports) property, with the `types` condition first. That is the only place they are declared: TypeScript's deprecated `moduleResolution: node` ignores `exports`, and Apollo Server 6 no longer ships the per-directory `package.json` files that used to paper over that.
* Smoke tests to ensure proper builds and importability exist in the `smoke-test` directory. If new deep imports are added, they should be incorporated into the smoke tests.
