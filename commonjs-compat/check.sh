#!/bin/bash
#
# Apollo Server 6 is published as ESM only, but we keep the door open to
# publishing CommonJS again in a 6.x minor. Two things would make that hard:
# source that only compiles as ESM (top-level await, import.meta), and runtime
# dependencies that are themselves ESM only. This check catches both:
#
# 1. It compiles the ESM-only packages as CommonJS, with the tsconfig files in
#    this directory. tsc rejects top-level await and import.meta under
#    `module: commonjs`. `npm run compile` does not build this output, and the
#    script deletes it when it exits, so nothing is left for npm pack to find.
# 2. It require()s every module of that output in a Node process started with
#    --no-experimental-require-module, so that an ESM-only dependency fails to
#    load. On Node 22.12+ a plain require() of an ESM-only package silently
#    succeeds via require(esm), so without that flag this would keep passing
#    after we picked up such a dependency.
#
# Run it with `npm run check:commonjs`; CI runs it on the oldest supported Node.

set -e
set -x

cd "$(dirname "${BASH_SOURCE[0]}")/.."

PACKAGES=(server plugin-response-cache integration-testsuite)

# The CommonJS output has to live inside each package (so that Node resolves
# the package's own dependencies when the modules are required below), which
# is where npm pack would find it. Remove it on the way out, pass or fail.
cleanup() {
  for package in "${PACKAGES[@]}"; do
    rm -rf "packages/$package/dist/cjs"
  done
}
trap cleanup EXIT

# The ESM build (whose declarations the CommonJS build resolves types from) and
# the CommonJS builds of the two packages that still publish one (which the
# require() step loads).
npm run compile
npx tsc --build commonjs-compat/tsconfig.json

CJS_DIRS=()
for package in "${PACKAGES[@]}"; do
  dir="$PWD/packages/$package/dist/cjs"
  # Tell Node that the .js files in this directory are CommonJS.
  echo '{"type":"commonjs"}' > "$dir/package.json"
  CJS_DIRS+=("$dir")
done

# preload.cjs redirects the response cache plugin's and the testsuite's
# require('@apollo/server') to this CommonJS build; the installed package is
# ESM only, so the require() would otherwise fail for the wrong reason.
find "${CJS_DIRS[@]}" -name '*.js' -print0 | xargs -0 node \
  --no-experimental-require-module \
  --require ./commonjs-compat/preload.cjs \
  -e 'for (const file of process.argv.slice(1)) require(file)'

set +x
echo "CommonJS compatibility check passed: every module of the CommonJS build loads with require(esm) disabled."
