/**
 * An oxlint plugin that adds `mosaic/no-restricted-syntax`, because oxlint has no built-in
 * `no-restricted-syntax`. The rule takes the same options as ESLint's: each one is a selector
 * for the code to refuse and the message to report there. `oxlint.config.ts` loads this file.
 */

interface SyntaxRestriction {
  selector: string;
  message: string;
}

interface RuleContext {
  options: SyntaxRestriction[];
  report(problem: { node: unknown; message: string }): void;
}

/** Returns one visitor per selector. Selectors must differ, or the last one replaces the others. */
function createSelectorVisitors(context: RuleContext) {
  return Object.fromEntries(
    context.options.map(({ selector, message }) => [
      selector,
      (node: unknown) => context.report({ node, message }),
    ])
  );
}

export default {
  meta: { name: 'mosaic' },
  rules: {
    'no-restricted-syntax': {
      // The options are typed in oxlint.config.ts, so oxlint does not need a schema for them.
      meta: { schema: false },
      create: createSelectorVisitors,
    },
  },
};
