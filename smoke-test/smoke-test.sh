#!/bin/bash

set -e
set -x

# Go to the directory of this script.
cd "$(dirname "${BASH_SOURCE[0]}")"

node smoke-test.cjs

node smoke-test.mjs

node smoke-test-no-standalone.mjs

# Use rollup to bundle some ESM code. We want to see that the one that doesn't
# use `@apollo/server/standalone` doesn't need to include npm modules only used
# by `startStandaloneServer` such as `body-parser`.
ROLLUP_OUT_DIR=$(mktemp -d)
npx rollup smoke-test.mjs --config rollup.config.mjs --silent --file "$ROLLUP_OUT_DIR"/bundle.mjs
npx rollup smoke-test-no-standalone.mjs --config rollup.config.mjs --silent --file "$ROLLUP_OUT_DIR"/bundle-no-standalone.mjs

# Check that the bundle that uses startStandaloneServer has this string from body-parser:
grep 'Create a middleware to parse JSON bodies' "$ROLLUP_OUT_DIR"/bundle.mjs
# ... and that the one that doesn't, doesn't.
! grep 'Create a middleware to parse JSON bodies' "$ROLLUP_OUT_DIR"/bundle-no-standalone.mjs

# Nodenext needs its own special folder - for this test to exercise the case
# we're after, we need a package.json using type: module and a bleeding edge
# tsconfig using moduleResolution: nodenext. Let's run it before the others
# since this is the "pickiest" of the tests.
pushd nodenext
  npx tsc --build .
  node ./dist/smoke-test.js
popd

# Run the integration test suite under Jest: once with the runner taken from
# `@jest/globals` and once from the globals that `@types/jest` declares. This
# checks that both sets of Jest types satisfy `IntegrationTestRunner` and that
# the suite passes against `startStandaloneServer` under Jest's module system.
# Jest's own module loader cannot `require()` an ES module, so (as the migration
# guide tells Jest users) it runs with `--experimental-vm-modules`, which lets
# Jest 30.5+ on Node 24.9+ require() the ESM-only packages.
pushd jest
  npx tsc --build .
  NODE_OPTIONS=--experimental-vm-modules npx jest --config jest.config.cjs
popd

# Run the integration test suite under Node's built-in test runner, via the
# `NodeTestRunner` adapter that the testsuite exports.
pushd node-test
  npx tsc --build .
  node --test dist/integration.test.js
popd

# Ensure basic TypeScript builds work.
# (No cjs-node16 variant: TypeScript's `module: node16` cannot import an ESM-only
# package; `nodenext` can, from TypeScript 5.8. And no `moduleResolution: node`
# variant: that resolution ignores package exports, so it cannot find the
# `@apollo/server/standalone` entry point.)
npx tsc --build tsconfig.{esm,cjs-nodenext}.json
node generated/tsc/variants/nodenext/smoke-test.cjs
node generated/tsc/smoke-test.mjs

# Ensure that we at least type-check against a couple of versions of Apollo
# Gateway. Specifically:
# - 2.14.5 is the oldest version of `@apollo/gateway` whose peer dependency and
#   type definitions accept graphql@17, so it is the oldest version that can be
#   used with Apollo Server 6. (Earlier 2.x versions only type-check against
#   graphql@16.)
# - 2.x lets us test against the latest released 2.x version. (Theoretically it
#   would be better to pin a specific version and let Renovate update it so that
#   the Renovate PRs fail instead of `main` but this is simpler for now.)
#
# Prior to Apollo Server 5, we also tested against various versions of Gateway
# 0.x. However, Gateway 0.x has been EOL since September 2023, so we no longer
# test against it.
pushd gateway-compatibility
  for version in 2.14.5 2.x; do
    npm i --no-save "@apollo/gateway@$version"
    npx tsc --build tsconfig.json
  done
popd
