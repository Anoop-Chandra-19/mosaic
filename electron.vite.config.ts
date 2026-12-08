import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

const root = import.meta.dirname;
const rendererRoot = resolve(root, 'src/renderer');
const sharedAlias = { '@shared': resolve(root, 'src/shared') };
const rendererAlias = [
  ...Object.entries(sharedAlias).map(([find, replacement]) => ({ find, replacement })),
  { find: '@', replacement: resolve(rendererRoot, 'src') },
  // Every `cn` import, including shadcn's, resolves to the version that knows the type roles.
  { find: /^cn$/, replacement: resolve(rendererRoot, 'src/lib/utils.ts') },
];
/**
 * The developer tools do nothing when imported, because each part runs only when the shell
 * mounts it. This function tells the bundler so. A release build never mounts the tools, so
 * the bundler leaves out every one of their modules, including tables that are built with
 * a call such as `.map` or a store's `create`.
 */
const DEV_TOOLS_FOLDER = resolve(rendererRoot, 'src/features/dev-tools');
const hasSideEffects = (id: string) => !id.startsWith(DEV_TOOLS_FOLDER);

const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
  version: string;
};

/** The fields of a React Compiler log event that this config reads. */
interface ReactCompilerEvent {
  kind: string;
  fnLoc?: { start?: { line: number } } | null;
  detail?: { reason?: string; options?: { reason?: string } };
}

/**
 * Prints the file, line and reason for each function the React Compiler refuses. The build
 * then fails because of `panicThreshold`, but the compiler's own error does not name the file.
 */
const reactCompilerLogger = {
  logEvent(fileName: string | null, event: ReactCompilerEvent) {
    if (event.kind !== 'CompileError') return;
    const place = `${relative(root, fileName ?? 'an unknown file')}:${event.fnLoc?.start?.line ?? '?'}`;
    const reason = event.detail?.reason ?? event.detail?.options?.reason ?? 'No reason given';
    console.error(`The React Compiler refused the function at ${place}: ${reason}`);
  },
};

/**
 * The renderer never needs the network: fonts are local, PDF export runs on the user's
 * computer, and AI calls happen in the main process. So the policy allows only the app's own
 * files. Even a script injected into the page could not load code or send the resume
 * anywhere.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // react-pdf lays out pages with yoga-layout, which is WebAssembly. This allows compiling
  // Wasm only; JavaScript eval and new Function stay blocked.
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/**
 * Adds the policy to production builds only, because Vite's dev server injects an inline
 * script for hot reloading, which the policy would block.
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'mosaic:content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  main: {
    // `@assets` is the root `assets/` folder, which holds the window icon. electron-vite copies
    // each `?asset` import into the build. A folder named `resources/` would not be copied,
    // because electron-vite expects the packager to ship that folder itself.
    resolve: { alias: { ...sharedAlias, '@assets': resolve(root, 'assets') } },
    build: {
      outDir: resolve(root, 'out/main'),
      rollupOptions: { input: resolve(root, 'src/main/index.ts') },
    },
  },
  preload: {
    resolve: { alias: sharedAlias },
    build: {
      outDir: resolve(root, 'out/preload'),
      rollupOptions: {
        input: resolve(root, 'src/preload/index.ts'),
        // A sandboxed preload cannot load ES modules, and the package is "type": "module",
        // so the output must be CommonJS with an explicit .cjs extension.
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    root: rendererRoot,
    envDir: root,
    resolve: { alias: rendererAlias },
    define: { __APP_VERSION__: JSON.stringify(version) },
    plugins: [
      tailwindcss(),
      react({
        babel: {
          // Keep the compiler first: it must analyze components before other Babel transforms.
          // `all_errors` fails the build when the compiler refuses a component or hook.
          // Without it, the compiler skips that function and the build still succeeds.
          plugins: [
            [
              'babel-plugin-react-compiler',
              { panicThreshold: 'all_errors', logger: reactCompilerLogger },
            ],
          ],
        },
      }),
      contentSecurityPolicy(),
    ],
    build: {
      outDir: resolve(root, 'out/renderer'),
      rollupOptions: {
        input: resolve(rendererRoot, 'index.html'),
        treeshake: { moduleSideEffects: hasSideEffects },
      },
    },
  },
});
