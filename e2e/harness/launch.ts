import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  _electron as electron,
  test as base,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { pinProcessTreeToCore, readAppCore } from './pinToAppCore';
import { SCREEN_SIZE, startXvfb } from './startXvfb';

const APP_DIR = path.resolve(import.meta.dirname, '../..');

/** Windows may release Electron's profile handles after the app has closed. */
export function removeAppProfile(userDataDir: string): void {
  fs.rmSync(userDataDir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
}

export interface LaunchedApp {
  app: ElectronApplication;
  page: Page;
  /** A fresh profile per launch, so tests never touch the real ~/.config/Mosaic. */
  userDataDir: string;
  /** Console errors and uncaught exceptions from the renderer. */
  errors: string[];
}

export interface LaunchOptions {
  /**
   * The first-run tour starts over a fresh profile's first resume and would stand in front
   * of every test; only the tour's own tests want it.
   */
  showTour?: boolean;
  /**
   * History tips come up beside rows a moment after a list opens, and would cover what a
   * test clicks next; only the tips' own tests want them.
   */
  showHistoryTips?: boolean;
  /** Command-line switches of the app's own, for a test of what they do. */
  extraArgs?: string[];
}

type LaunchApp = (existingUserDataDir?: string, options?: LaunchOptions) => Promise<LaunchedApp>;

interface WorkerFixtures {
  workerDisplay: string | undefined;
  launchApp: LaunchApp;
}

/** Every launch, including manual relaunches, is bound to its worker's desktop. */
export const test = base.extend<object, WorkerFixtures>({
  workerDisplay: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright requires destructured fixture dependencies.
    async ({}, runWithDisplay) => {
      if (process.platform !== 'linux') {
        await runWithDisplay(undefined);
        return;
      }
      const server = await startXvfb();
      try {
        await runWithDisplay(server.display);
      } finally {
        await server.stop();
      }
    },
    { scope: 'worker' },
  ],
  launchApp: [
    async ({ workerDisplay }, runWithLauncher) => {
      await runWithLauncher((existingUserDataDir, options) =>
        launchApp(workerDisplay, existingUserDataDir, options)
      );
    },
    { scope: 'worker' },
  ],
});

/**
 * Launches the built app (`out/`) — run `electron-vite build` first. Pass the
 * `userDataDir` of an earlier launch to relaunch over the same data.
 */
async function launchApp(
  workerDisplay: string | undefined,
  existingUserDataDir?: string,
  { showTour = false, showHistoryTips = false, extraArgs = [] }: LaunchOptions = {}
): Promise<LaunchedApp> {
  if (process.platform === 'linux' && !workerDisplay) {
    throw new Error(
      'Electron E2E launches require the worker Xvfb fixture, never the host display'
    );
  }
  const userDataDir = existingUserDataDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'mosaic-e2e-'));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  const args = [APP_DIR, `--user-data-dir=${userDataDir}`, ...extraArgs];
  if (process.platform === 'linux') {
    // Never inherit the host desktop, even when the test runner is itself under xvfb-run.
    env.DISPLAY = workerDisplay!;
    delete env.WAYLAND_DISPLAY;
    delete env.XAUTHORITY;
    // The window buttons then follow the default layout, not the host desktop's.
    delete env.XDG_CURRENT_DESKTOP;
    args.push('--ozone-platform=x11');
    // No session bus, so no Secret Service: saving, testing, or erasing keys can never
    // reach the desktop's real keychain, and every run sees the no-keychain fallback.
    env.DBUS_SESSION_BUS_ADDRESS = `unix:path=${path.join(userDataDir, 'no-session-bus')}`;
  }

  // Playwright otherwise adds --no-sandbox on Linux, masking sandbox regressions.
  const app = await electron.launch({ args, env, chromiumSandbox: true }).catch((error) => {
    if (!existingUserDataDir) removeAppProfile(userDataDir);
    throw error;
  });
  const appCore = readAppCore();
  if (appCore !== undefined) pinProcessTreeToCore(app.process().pid!, appCore);
  const page = await app.firstWindow();
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('domcontentloaded');
  if (process.platform === 'linux') {
    await checkScreenSize(app).catch(async (error) => {
      await app.close();
      if (!existingUserDataDir) removeAppProfile(userDataDir);
      throw error;
    });
  }
  if (!existingUserDataDir && (!showTour || !showHistoryTips)) {
    await seedLearning(page, { hasSeenTour: !showTour, areTipsOn: showHistoryTips });
  }
  return { app, page, userDataDir, errors };
}

/**
 * The app sizes its window from the monitor, and a narrow window hides panels that the tests
 * use. Without this check, a wrong monitor size shows up as unrelated missing elements.
 */
async function checkScreenSize(app: ElectronApplication): Promise<void> {
  const { width, height } = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().size);
  const received = `${width}x${height}`;
  if (received !== SCREEN_SIZE) {
    throw new Error(
      `Expected a ${SCREEN_SIZE} test screen, received ${received}. ` +
        'Check how the installed Xvfb version sets its monitor size.'
    );
  }
}

/**
 * Stores the tour as seen, as finishing it would, and the history tips as off, as their
 * switch would, then reloads so the app reads them.
 */
async function seedLearning(page: Page, seed: { hasSeenTour: boolean; areTipsOn: boolean }) {
  await page.evaluate(
    ({ hasSeenTour, areTipsOn }) =>
      window.mosaic.db.settings.set(
        'renderer.ui',
        JSON.stringify({
          state: { hasSeenTour, historyTips: { isOn: areTipsOn, seen: {} } },
          version: 0,
        })
      ),
    seed
  );
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
}

/** Registers hooks that give each test in the file a freshly launched app. */
export function withApp(options?: LaunchOptions): () => LaunchedApp {
  let current: LaunchedApp | undefined;
  test.beforeEach(async ({ launchApp }) => {
    current = await launchApp(undefined, options);
  });
  test.afterEach(async () => {
    if (!current) return;
    await current.app.close();
    removeAppProfile(current.userDataDir);
    current = undefined;
  });
  return () => {
    if (!current) throw new Error('The app is only available inside a test.');
    return current;
  };
}
