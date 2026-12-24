# Mosaic — Modular Resume Builder

Local-first Electron app. Everything stays on the user's machine; there is no server.
The app must be able to read and upgrade everything it writes to disk.

## Read guidance for the area you change

`AGENTS.md` symlinks to `CLAUDE.md` at each scope; edit only the canonical `CLAUDE.md`.
Paths below are relative to the repository root. Read the relevant files before editing:

- Main, preload, IPC, SQLite, migrations, or secrets: `src/main/CLAUDE.md`.
- Renderer UI, state, or styling: `src/renderer/CLAUDE.md`.
- Interface type, colours, or controls: `docs/typography.md` and `src/renderer/CLAUDE.md`.
- Import readers, parsing, or review: `src/renderer/src/features/import/CLAUDE.md`.
- Resume schema, header, sections, preview, import, or export: `docs/resume-format.md`.
- Setup, full source tree, and scripts: `README.md`.
- Development data, React Compiler background, and e2e details: `docs/development.md`.

## Code navigation and dependency checks

- For broad relationship or impact questions, use the optional local graph before broad
  source searches: `bun run graph query "<question>"`, `bun run graph explain "<symbol>"`,
  or `bun run graph path "<symbol>" "<symbol>"`. Read the returned source files before editing;
  graph edges are navigation hints, not proof of behavior or architectural compliance.
- If the graph is missing or stale after source changes or a branch switch, refresh with
  `bun run graph:build` (needs uv). If unavailable or incomplete, use targeted search normally;
  do not block work, read the entire graph JSON, or install assistant/search hooks.
- `bun run check:deps` checks source import cycles (type-only included), unresolved imports,
  and process/renderer-layer boundaries. Report existing violations; do not suppress them
  or refactor unrelated code just to make the check pass.
- These tools are development-only, not app dependencies or build prerequisites. Graphify
  uses code-only extraction with model backends and query logging disabled; generated files
  stay gitignored. Setup, privacy exclusions, and limitations: `docs/development.md`.

## Architecture and boundaries

- Electron 45 + electron-vite: `src/main/`, sandboxed `src/preload/`, and
  `src/renderer/index.html` + `src/renderer/src/`. Root `e2e/` tests the whole built app;
  `scripts/` holds release helpers and six checks run by hand, never in CI: the transcript check
  (`scripts/transcript-check/`, the assistant's pane under 2,000 messages), the agent evals
  (`scripts/agent-evals/`, with your own keys), the page-break sweep
  (`scripts/page-break-sweep/`, needs LibreOffice), the typing check
  (`scripts/typing-check/`, whether the live preview keeps up), the speed check
  (`scripts/speed-check/`, long tasks and late frames in everyday flows), and the memory check
  (`scripts/memory-check/`, what each process holds and whether views leak). The speed and
  memory checks load a development profile (Worst case, Heavy) through the developer tools;
  the typing check pastes `scripts/large-resume.ts`'s resumes. The app checks share
  `run-under-load.ts` (`--load N`) and `compared-results.ts` (each run against the last).
  Build output is `out/`.
- React 19 + React Compiler, TypeScript, Tailwind v4, Zustand, Radix/shadcn,
  Phosphor (`@phosphor-icons/react`, `*Icon` names, bold weight by default).
  `@/` maps to `src/renderer/src/`; `@shared/` maps to `src/shared/`.
- Renderer has no Node, raw IPC, or network. Use only `window.mosaic`, through the services
  in `src/renderer/CLAUDE.md`: `db`, `files` (main's Save/Open dialogs), `backup`, `secrets`
  (write-only keys), `modelProviders` (the models on a server the user runs), `agent` (the assistant's runs,
  which happen in main; the page runs their tools), and `app`. Main owns SQLite and validates
  every argument; database refusals use `DbResult` codes (`not-found`, `stale-rev`,
  `invalid-argument`).
- `src/shared/` is for environment-neutral contracts and logic used across processes:
  no React, DOM, or Electron implementations. Renderer-only code stays in the renderer.
- Keep feature code and tests together, folders flat until subfolders help navigation,
  and abstractions driven by actual reuse. Don't reorganize unrelated code.
- Unit tests go in a `__tests__/` folder beside the code they cover, never directly beside
  the module; test-only helpers and fixtures live there too. Root `e2e/` holds Playwright specs,
  a folder for each area of the app (`editor/`, `history/`, …), with their shared launch
  and helpers in `e2e/harness/`.

## Commands and dependencies

Bun and npm both work (Node ≥ 26, the LTS in `.node-version`): `bun run <script>` = `npm run <script>`;
`bunx` = `npx`.

- `bun run build` — type-check and build all three processes.
- `bun run test` — Vitest. `bun run lint` — Oxlint. Rules are in
  `oxlint.config.ts`; `scripts/oxlint/` holds the plugin for the one rule oxlint lacks.
- `bun run format` — Oxfmt. `bun run format:check` — check formatting without writing.
  Preferences are in `.oxfmtrc.json`; package-key sorting stays off.
- `bun run test:e2e` — build + Playwright. Linux needs `Xvfb`; each worker owns a separate
  virtual X11 desktop (no outer `xvfb-run`). Linux defaults to 4 workers, other platforms to 1;
  override with `--workers=N`. Each launch must use a throwaway `--user-data-dir` and no
  D-Bus session on Linux: never the real profile or keychain. Import `test` from
  `e2e/harness/launch.ts`; manual launches use the `launchApp` fixture, not a standalone
  function.
- `bun run dev` uses the gitignored `.dev-data/`, never installed Mosaic's profile.
  Quit the app before `bun run dev:reset`, which deletes that development data and the dev
  keychain's API keys.
- `bun run db:freeze` is a release step, not validation; see `src/main/CLAUDE.md`.
- Don't add dependencies without asking. Only main-process runtime modules belong in
  `dependencies` (`better-sqlite3`, `@napi-rs/keyring`, `openai`), pinned exactly when they
  are a provider's SDK; renderer modules go in
  `devDependencies` because Vite bundles them.
- After dependency changes, run `bun install`, then `npm install --package-lock-only`;
  include both lockfiles. Dependencies need no install scripts; npm 11 skipped-script notices
  are expected. Bun's `trustedDependencies` allows better-sqlite3 builds without prebuilds.
  Electron 45 has no install script, so the root `postinstall` runs `install-electron` to
  download its binary; `electron-vite dev` fails with "Electron uninstall" without it.
- Keep `@types/node` on the major version of the Node inside Electron (24 for Electron 45),
  not the one in `.node-version`: main runs on Electron's Node.
- Hooks enforce Oxlint + Oxfmt on staged files and conventional commit messages.

## Data safety

- Documents never use Zustand `persist`. `resumeStore` autosaves through `drafts.save`;
  `flushDraft()` saves immediately. Flush before any database read of the current draft
  (switch, duplicate, import, restore, backup). Window close waits for it, up to 2 seconds.
- Preferences use `uiStore` / `agentSettingsStore` with `settingsStorage`; main seeds the settings
  before the stores hydrate and the first paint.
- Bundles (`src/shared/types/bundle.ts`) are readable JSON: every template, its draft,
  and full history. Mosaic JSON exports the same for one template. Never include settings,
  AI configuration, keys, or conversations. API keys never reach the renderer or database.
- Pre-v1 resume schema: keep `CURRENT_SCHEMA_VERSION` at 1; edit `DEFAULT_RESUME` and types
  directly, without migration steps. Keep `migrateResume.ts`: main runs every stored resume
  through it, and `parseBundle` refuses newer schemas. Start version bumps at first release.
- Never use a real person's resume as a test fixture; build fictional test files.

## Naming

- Name responsibilities using domain terms (`resume`, `entry`, `draft`), not vague
  `doc` / `data` / `item` where meaning would be lost.
- Functions: verb + subject + useful qualifier (`parseResumeLines`, `copyTextToClipboard`).
  Expose important effects (`parseAndMigrateStoredResume`); distinguish parsing, validation,
  formatting, and persistence. Include units when useful. Be explicit, not repetitive:
  `drafts.save()` and `saveDraft()` are both clear; local names can be short.
- Component files: PascalCase matching the component. Other TS modules: camelCase matching
  the main operation or subject + responsibility. Avoid catch-all utils/helpers/manager files.
- Stores: `<subject>Store.ts`; type modules: domain names; tests: `__tests__/<module>.test.ts`;
  folders: kebab-case. Use `.tsx` only for JSX; keep tool-required and shadcn names unchanged.
  `src/renderer/src/components/ui-kit.ts` is the explicitly named UI entry-point exception.
- Types/components: PascalCase; functions/variables: camelCase; fixed module constants:
  SCREAMING_SNAKE_CASE. Acronyms are words (`Pdf`, `Ai`, `Db`, `Id`).
- Booleans: `is`/`has`/`can`/`should`; hooks: `use`; callbacks: `onDeleteEntry`;
  handlers: `handleDeleteEntry`; domain operations: `deleteEntry`.
- Apply to new code; rename existing code separately, one area at a time, updating references
  and running affected tests, build, and lint. Never rename persisted keys, database fields,
  IPC strings, or external-format fields as an internal naming cleanup.

## Structure

Someone new should understand a module, and how its files connect, in about 30 minutes.

- One responsibility per file, and the name says it: `diffResumes.ts` diffs resumes. If the
  honest description needs "and", it is two files; if it is a few lines only one file uses,
  it stays in that file. Never split just to make files smaller.
- A folder is a module, kept flat and imported file by file: no `index.ts` barrels, and no
  folder or file names that repeat in every module (`internal/`, `utils`). A subfolder is
  named for what it holds, and only once it helps navigation. The one re-export exception is
  `src/renderer/src/components/ui-kit.ts`: an explicit public surface for shared UI primitives
  and their text roles (`textVariantClasses` and `TextVariant`), not features, hooks, or
  internal helpers. Implementations and private helpers live in `src/renderer/src/components/kit/`;
  being in that folder does not make a file public. They use direct file imports, never back
  through `ui-kit.ts`. Higher-level components stay at the components root with direct imports;
  raw shadcn parts stay in `components/ui/`, unchanged. Implementation tests live in
  `components/kit/__tests__/`; the entry-point test stays in `components/__tests__/ui-kit.test.ts`.
- A module's main file opens with a short comment: what the module is for, the path data
  takes through its files, and which files other modules use. Other modules import only
  those; the rest are its steps and may change freely. Update the comment with the files.
- Dependencies point one way: a module's main functions use its steps, steps use types and
  shared helpers, and nothing imports back up. No import cycles, type-only ones included.
- The same between layers: `main` and `renderer` use `shared`, never each other; in the
  renderer, `features` → `components` → `stores` → `lib` and `types`.
- Types live with the code that produces them, unless several modules share them: then
  `src/shared/types/` across processes, `src/renderer/src/types/` within the renderer.
- Apply to new modules, and to existing ones when they are next reworked.

## Readability

- Write comments in plain, direct language. Name the thing or action instead of using vague
  phrases or clever shorthand. Explain intent, constraints, units, and compatibility rules;
  don't restate what the code already makes clear.
- Comments are full sentences with a subject and a verb. Not fragments ("Only what Mosaic
  uses."), not compressed clauses ("Kept while its space folds closed"), and not figurative
  verbs ("strands them", "stands on", "hands over"): say what happens.
- When a change edits a file, rewrite that file's comments and error messages that don't
  meet these rules, in the same change. Don't sweep files the change doesn't otherwise touch.
- Write errors in plain, specific language: name what failed and, for mismatches, show
  expected and received values (`Expected new content IDs for "entry", received "split"`).
  Distinguish missing values from wrong ones, and internal bugs from user-correctable
  refusals. Include only safe diagnostic values, never secrets or resume text.
- One job per function. When a function needs comments to mark its steps, make the steps
  named functions, so the top-level one reads as the list of steps.
- Closures in a long function that don't need its state become top-level functions with
  explicit inputs.
- Don't pack meaning into a string to split it apart later (`"extra:bullet"`); build the
  object once.
- Per-case wording or settings go in a table (`Record<Kind, …>`), not an `if`/`else` chain.
  At most one level of ternary.
- Short names (`n`, `i`, `a`) only in a few lines or a math loop. Elsewhere, name what it
  holds: `printedBefore`, not `was`.
- Write an algorithm once and share it.
- Inputs are typed. `unknown` is only for data from outside (IPC arguments, parsed files
  and settings, network replies, model output, caught errors); validate it there, once.
- A readability refactor changes no behavior: prove it against the old code with the tests,
  or a before/after comparison of outputs where tests don't reach.
