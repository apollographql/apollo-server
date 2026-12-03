import { describe, expect, it } from 'vitest';
import commonjsPlugin from '@rollup/plugin-commonjs';
import path from 'path';
import { rollup, type OutputOptions } from 'rollup';

// @rollup/plugin-commonjs declares its types as CommonJS, so under nodenext
// resolution the default import is typed as the module namespace rather than
// the plugin factory that its ESM build (the one actually loaded) exports.
const commonjs = commonjsPlugin as unknown as typeof commonjsPlugin.default;

// Bundles the published (ESM) build with Rollup, with @rollup/plugin-commonjs
// for the CommonJS dependencies, and evaluates the result: a circular import
// between our modules would throw here.
describe('rollup', () => {
  it('bundles the ESM build without circular dependency issues', async () => {
    const outputOptions: OutputOptions = {
      exports: 'named',
      name: 'apollo',
      format: 'umd',
      // The ESM build has dynamic imports; UMD output needs them inlined.
      inlineDynamicImports: true,
    };
    const bundle = await rollup({
      input: path.resolve(
        import.meta.dirname,
        '..',
        '..',
        'dist',
        'esm',
        'index.js',
      ),
      plugins: [commonjs()],
      onwarn: () => {
        /* suppress warnings */
      },
    });
    const { output } = await bundle.generate(outputOptions);
    await bundle.close();
    const indexBundle = output[0].code;
    let varDefinedAfterBundle;
    eval(`${indexBundle}; varDefinedAfterBundle = 'foo';`);
    expect(varDefinedAfterBundle).toEqual('foo');
  });
});
