import { describe, expect, it } from 'vitest';
import commonjsPlugin from '@rollup/plugin-commonjs';
import path from 'path';
import { rollup, type OutputOptions } from 'rollup';

// @rollup/plugin-commonjs declares its types as CommonJS, so under nodenext
// resolution the default import is typed as the module namespace rather than
// the plugin factory that its ESM build (the one actually loaded) exports.
const commonjs = commonjsPlugin as unknown as typeof commonjsPlugin.default;

describe('@rollup/plugin-commonjs', () => {
  it('bundles into es6 without circular dependencies issues', async () => {
    const outputOptions: OutputOptions = {
      exports: 'named',
      name: 'apollo',
      format: 'umd',
    };
    const bundle = await rollup({
      input: path.resolve(
        import.meta.dirname,
        '..',
        '..',
        'dist',
        'cjs',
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
