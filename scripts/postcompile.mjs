// @ts-check
// This script writes package.json files to the generated code directories
// teaching Node that .js files in those directories use the corresponding
// module formats. (It doesn't revert the packageVersion.ts update from
// precompile.ts; that gets done directly in the compile script, whether or not
// tsc succeeds.)
//
// This script expects to be run from the project root (as `npm run` does).

import path from 'path';
import { writeFileSync } from 'fs';

// Every package is built as ESM; only these still publish a CommonJS build
// (the ESM-only packages' CommonJS builds are made and marked by
// commonjs-compat/check.sh alone).
const packages = [
  { dir: 'cache-control-types', cjs: true },
  { dir: 'gateway-interface', cjs: true },
  { dir: 'integration-testsuite' },
  { dir: 'plugin-response-cache' },
  { dir: 'server' },
  { dir: 'usage-reporting-protobuf', outDir: 'generated', cjs: true },
];
// Tell Node what kinds of files the ".js" files in these subdirectories are.
for (const { dir, outDir = 'dist', cjs = false } of packages) {
  writeFileSync(
    path.join('packages', dir, outDir, 'esm', 'package.json'),
    JSON.stringify({ type: 'module' }),
  );
  if (cjs) {
    writeFileSync(
      path.join('packages', dir, outDir, 'cjs', 'package.json'),
      JSON.stringify({ type: 'commonjs' }),
    );
  }
}
