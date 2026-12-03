import importX from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import tseslint from 'typescript-eslint';

// We have enabled specific lint rules on this repo rather than enabling sets of
// recommended rules. (We may want to enable recommended rules later, though
// many of them might fail for now.)

export default tseslint.config(
  // Files to completely ignore.
  {
    ignores: [
      '**/dist/**',
      '**/generated/**',
      '**/coverage/**',
      'smoke-test/**',
    ],
  },
  // Rules to apply to all TypeScript files.
  {
    files: ['**/*.ts'],
    extends: [
      // Enable typescript-eslint (without any enabled rules).
      tseslint.configs.base,
      // Enable eslint-plugin-import-x's typescript configuration (without any
      // enabled rules).
      importX.flatConfigs.typescript,
    ],
    settings: {
      // Resolve imports with eslint-import-resolver-typescript, which
      // understands TypeScript extension mapping (`./x.js` for `./x.ts`).
      'import-x/resolver-next': [createTypeScriptImportResolver()],
    },
    rules: {
      // Make sure we always use `import type` when we can get away with it.
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          prefer: 'type-imports',
          fixStyle: 'inline-type-imports',
        },
      ],
    },
  },
  // Rules that do not apply to test code.
  {
    files: ['**/*.ts'],
    ignores: ['**/__tests__/**/*.ts'],
    rules: {
      // Enable import-x/extensions on all TS files because our ESM builds require
      // you to specify local imports as full paths with extensions. We don't
      // need this on tests because Vitest doesn't require it.
      'import-x/extensions': ['error', 'ignorePackages'],
      // Disallow importing a node module without it being specified in
      // package.json. We don't enable this for tests because we regularly
      // import packages from the top-level package.json in our tests, and
      // there's not an easy way in the configuration to say "look at the
      // auto-detected closest package.json to the file AND this other specific
      // one".

      // https://github.com/import-js/eslint-plugin-import/issues/1913
      'import-x/no-extraneous-dependencies': 'error',
    },
  },
);
