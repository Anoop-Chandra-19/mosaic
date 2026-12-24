import { defineConfig } from 'oxlint';

interface ClassStringRule {
  pattern: RegExp;
  message: string;
}

/** Class strings the renderer refuses, each with where to look instead. */
const STYLE_RULES: ClassStringRule[] = [
  {
    pattern: /(^|[\s:'"`])text-\[/,
    message: 'Use a type role (<Text variant>, text-body, text-meta, …), not an arbitrary size.',
  },
  {
    pattern: /(^|[\s:'"`])text-(xs|sm|base|lg|[2-9]?xl)\b/,
    message: 'Use a type role (<Text variant>, text-body, text-meta, …), not a Tailwind size.',
  },
  {
    pattern: /(^|[\s:'"`])font-(thin|extralight|light|normal|medium|semibold|bold|extrabold)\b/,
    message: 'Use a weight token: font-regular, font-control, font-strong or font-tag.',
  },
  {
    pattern:
      /-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/,
    message:
      'Use a colour token from index.css (ink-*, line-*, amber, add, del, …), not a palette shade.',
  },
  {
    pattern: /(^|[\s:'"`])[a-z-]+-(white|black)\b/,
    message: 'Use a colour token from index.css (background, foreground, …), not white or black.',
  },
  {
    pattern: /\[[^\]]*(oklch\(|rgba?\(|hsla?\(|#[0-9a-fA-F]{3,8}\b)/,
    message: 'Use a colour token from index.css, or add one for both themes, not a literal colour.',
  },
  {
    pattern: /(^|[\s:'"`])shadow-(sm|md|lg|xl|2xl)\b/,
    message: 'Use a shadow token: shadow-overlay, shadow-lifted or shadow-floating.',
  },
];

/** Allowed only in components/: feature code uses the role or the shared look that has it. */
const SHARED_LOOK_RULES: ClassStringRule[] = [
  {
    pattern: /(^|[\s:'"`])(tracking|leading)-\[/,
    message:
      'Use the role’s own tracking and line height, or a shared look in components/ (Badge, an AppButton size), not an arbitrary value.',
  },
];

/** shadcn's parts are reached only through the App* wrappers in components/kit/. */
const UI_PRIMITIVE_IMPORTS = {
  regex: '(^|/)components/ui/',
  message:
    'Use the App* wrapper from @/components/ui-kit (AppButton, AppMenu, AppInput, …), or add one.',
};

/** Implementations must not import the entry point that re-exports them. */
const UI_KIT_IMPORTS = {
  regex: '(^|/)(components/)?ui-kit([.]ts)?$',
  message:
    'Inside components/, import the named component file directly, never back through ui-kit.',
};

/** Stored data is read and written through its store; only stores reach the database. */
const STORAGE_IMPORTS = {
  regex: '(^|/)lib/services/(storageService|mosaicDb|readCache|settingsStorage)$',
  allowImportNames: ['DbError'],
  message:
    'Read and write stored data through its store (templateStore, …), which exports what features need.',
};

/** Stores reach the database through the storage service, which keeps its reads fresh. */
const DB_CLIENT_IMPORTS = {
  regex: '(^|/)lib/services/(mosaicDb|readCache)$',
  allowImportNames: ['DbError'],
  message: 'Use `storage` from lib/services/storageService, adding what it is missing there.',
};

/** In main, only db/ talks to SQLite; everything else passes the handle to db/'s functions. */
const SQLITE_MESSAGE =
  'Only src/main/db/ talks to SQLite. Call a db/ function, or add one named for the operation; it runs its own transaction.';

/** The resume page (Arial, exact points, black on white in both themes) keeps its own style. */
const RESUME_PAGE_FILES = [
  'src/renderer/src/features/preview/**',
  'src/renderer/src/features/document-diff/PageMarkParts.tsx',
  'src/renderer/src/features/suggestions/review/page/SuggestionMark.tsx',
  'src/renderer/src/lib/resume/**',
];

/** Returns two `mosaic/no-restricted-syntax` options per rule: plain strings and templates. */
function restrictClassStrings(rules: ClassStringRule[]) {
  return rules.flatMap(({ pattern, message }) => [
    { selector: `Literal[value=${pattern}]`, message },
    { selector: `TemplateElement[value.raw=${pattern}]`, message },
  ]);
}

export default defineConfig({
  plugins: ['typescript', 'react'],
  jsPlugins: ['./scripts/oxlint/restrictedSyntaxPlugin.ts'],
  // Every rule is listed below, so an oxlint update cannot turn on new ones.
  categories: { correctness: 'off' },
  options: { reportUnusedDisableDirectives: 'warn' },
  env: { builtin: true, browser: true },
  ignorePatterns: ['dist', 'out', 'release'],
  overrides: [
    {
      files: ['**/*.{ts,tsx}'],
      rules: {
        'for-direction': 'error',
        'no-async-promise-executor': 'error',
        'no-case-declarations': 'error',
        'no-compare-neg-zero': 'error',
        'no-cond-assign': 'error',
        'no-constant-binary-expression': 'error',
        'no-constant-condition': 'error',
        'no-control-regex': 'error',
        'no-debugger': 'error',
        'no-delete-var': 'error',
        'no-dupe-else-if': 'error',
        'no-duplicate-case': 'error',
        'no-empty': 'error',
        'no-empty-character-class': 'error',
        'no-empty-pattern': 'error',
        'no-empty-static-block': 'error',
        'no-ex-assign': 'error',
        'no-extra-boolean-cast': 'error',
        'no-fallthrough': 'error',
        'no-global-assign': 'error',
        'no-invalid-regexp': 'error',
        'no-irregular-whitespace': 'error',
        'no-loss-of-precision': 'error',
        'no-misleading-character-class': 'error',
        'no-nonoctal-decimal-escape': 'error',
        'no-prototype-builtins': 'error',
        'no-regex-spaces': 'error',
        'no-self-assign': 'error',
        'no-shadow-restricted-names': 'error',
        'no-sparse-arrays': 'error',
        'no-unsafe-finally': 'error',
        'no-unsafe-optional-chaining': 'error',
        'no-unused-labels': 'error',
        'no-unused-private-class-members': 'error',
        'no-useless-backreference': 'error',
        'no-useless-catch': 'error',
        'no-useless-escape': 'error',
        'require-yield': 'error',
        'use-isnan': 'error',
        'valid-typeof': 'error',
        'no-var': 'error',
        'prefer-const': 'error',
        'prefer-rest-params': 'error',
        'prefer-spread': 'error',
        'no-array-constructor': 'error',
        'no-unused-expressions': 'error',
        'no-unused-vars': 'error',

        'typescript/ban-ts-comment': 'error',
        'typescript/no-duplicate-enum-values': 'error',
        'typescript/no-empty-object-type': 'error',
        'typescript/no-explicit-any': 'error',
        'typescript/no-extra-non-null-assertion': 'error',
        'typescript/no-misused-new': 'error',
        'typescript/no-namespace': 'error',
        'typescript/no-non-null-asserted-optional-chain': 'error',
        'typescript/no-require-imports': 'error',
        'typescript/no-this-alias': 'error',
        'typescript/no-unnecessary-type-constraint': 'error',
        'typescript/no-unsafe-declaration-merging': 'error',
        'typescript/no-unsafe-function-type': 'error',
        'typescript/no-wrapper-object-types': 'error',
        'typescript/prefer-as-const': 'error',
        'typescript/prefer-namespace-keyword': 'error',
        'typescript/triple-slash-reference': 'error',

        'react/rules-of-hooks': 'error',
        'react/exhaustive-deps': 'warn',
        'react/static-components': 'error',
        'react/use-memo': 'error',
        'react/preserve-manual-memoization': 'error',
        'react/incompatible-library': 'warn',
        'react/immutability': 'error',
        'react/globals': 'error',
        'react/refs': 'error',
        'react/set-state-in-effect': 'error',
        'react/error-boundaries': 'error',
        'react/purity': 'error',
        'react/set-state-in-render': 'error',
        'react/unsupported-syntax': 'warn',
        'react/only-export-components': ['error', { allowConstantExport: true }],
      },
    },
    {
      files: ['src/renderer/src/**/*.{ts,tsx}'],
      excludeFiles: [
        'src/renderer/src/components/ui/**',
        'src/renderer/src/components/kit/App*.tsx',
      ],
      rules: {
        'no-restricted-imports': ['error', { patterns: [UI_PRIMITIVE_IMPORTS] }],
      },
    },
    {
      // Rule options replace, never merge, so this list repeats the one above.
      files: ['src/renderer/src/{features,components}/**/*.{ts,tsx}'],
      excludeFiles: [
        'src/renderer/src/components/ui/**',
        'src/renderer/src/components/kit/App*.tsx',
        '**/__tests__/**',
      ],
      rules: {
        'no-restricted-imports': ['error', { patterns: [UI_PRIMITIVE_IMPORTS, STORAGE_IMPORTS] }],
      },
    },
    {
      files: ['src/renderer/src/components/**/*.{ts,tsx}'],
      excludeFiles: ['src/renderer/src/components/ui/**', '**/__tests__/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          { patterns: [UI_PRIMITIVE_IMPORTS, STORAGE_IMPORTS, UI_KIT_IMPORTS] },
        ],
      },
    },
    {
      // App wrappers build on raw shadcn parts, but still cannot import their own entry point.
      files: ['src/renderer/src/components/kit/App*.tsx'],
      rules: {
        'no-restricted-imports': ['error', { patterns: [UI_KIT_IMPORTS] }],
      },
    },
    {
      files: ['src/renderer/src/stores/**/*.{ts,tsx}'],
      excludeFiles: ['**/__tests__/**'],
      rules: {
        'no-restricted-imports': ['error', { patterns: [UI_PRIMITIVE_IMPORTS, DB_CLIENT_IMPORTS] }],
      },
    },
    {
      // Interface type and colour come from the roles and tokens in index.css.
      files: ['src/renderer/src/**/*.{ts,tsx}'],
      excludeFiles: ['src/renderer/src/components/ui/**', ...RESUME_PAGE_FILES, '**/__tests__/**'],
      rules: {
        'mosaic/no-restricted-syntax': ['error', ...restrictClassStrings(STYLE_RULES)],
      },
    },
    {
      // A spacing the roles don't carry is a shared look, written once in components/. This
      // block's list replaces the one above, so it repeats STYLE_RULES.
      files: ['src/renderer/src/**/*.{ts,tsx}'],
      excludeFiles: ['src/renderer/src/components/**', ...RESUME_PAGE_FILES, '**/__tests__/**'],
      rules: {
        'mosaic/no-restricted-syntax': [
          'error',
          ...restrictClassStrings([...STYLE_RULES, ...SHARED_LOOK_RULES]),
        ],
      },
    },
    {
      // shadcn-managed primitives export their variant helpers next to the component
      // (e.g. toggleVariants for toggle-group). They are not hand-edited, so accept that.
      files: ['src/renderer/src/components/ui/**/*.tsx'],
      rules: { 'react/only-export-components': 'off' },
    },
    {
      // Main process, preload, scripts, and build configs run in Node, not the browser.
      files: ['src/main/**/*.ts', 'src/preload/**/*.ts', 'scripts/**/*.ts', '*.config.ts'],
      env: { node: true },
    },
    {
      // Tests may still check what was stored with SQL.
      files: ['src/main/**/*.ts'],
      excludeFiles: ['src/main/db/**', '**/__tests__/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          { paths: [{ name: 'better-sqlite3', allowTypeImports: true, message: SQLITE_MESSAGE }] },
        ],
        'mosaic/no-restricted-syntax': [
          'error',
          {
            selector: 'CallExpression[callee.property.name=/^(prepare|transaction|pragma)$/]',
            message: SQLITE_MESSAGE,
          },
        ],
      },
    },
  ],
});
