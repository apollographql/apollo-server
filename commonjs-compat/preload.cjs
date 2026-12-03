// Preloaded (node --require) by check.sh into the process that require()s the
// CommonJS builds. Our own packages are ESM only on purpose, so a require() of
// `@apollo/server` from the response cache plugin's CommonJS build would
// otherwise fail for the wrong reason; redirect those to the CommonJS builds,
// which is what a CommonJS-again release would do.
const Module = require('node:module');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const cjsDirs = {
  '@apollo/server': path.join(root, 'packages', 'server', 'dist', 'cjs'),
  '@apollo/server-plugin-response-cache': path.join(
    root,
    'packages',
    'plugin-response-cache',
    'dist',
    'cjs',
  ),
  '@apollo/server-integration-testsuite': path.join(
    root,
    'packages',
    'integration-testsuite',
    'dist',
    'cjs',
  ),
};

const originalResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  for (const [name, dir] of Object.entries(cjsDirs)) {
    if (request === name) return path.join(dir, 'index.js');
    if (request.startsWith(name + '/')) {
      return path.join(dir, request.slice(name.length + 1), 'index.js');
    }
  }
  return originalResolveFilename.call(this, request, ...rest);
};
