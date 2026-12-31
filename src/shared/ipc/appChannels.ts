import type { MosaicBackup } from '../types/backup';
import type { MosaicDev } from '../types/devTools';
import type { MosaicModelProviders } from '../types/modelProviders';
import type { MosaicSecrets } from '../types/secrets';
import type { MosaicWindowControls } from '../types/windowControls';

/** Main → renderer: the window is closing, so the page saves what is pending. */
export const FLUSH_REQUEST = 'app:flush';
/** Renderer → main: the pending saves have finished or failed, so the window may close. */
export const FLUSH_DONE = 'app:flushed';
/** Main → renderer: the user chose a Help menu item, one of `HELP_MENU_COMMANDS`. */
export const HELP_MENU_COMMAND = 'app:help-menu';
export const HELP_MENU_COMMANDS = ['shortcuts', 'copyViewAddress', 'about'] as const;
export type HelpMenuCommand = (typeof HELP_MENU_COMMANDS)[number];
/** Renderer → main: the theme changed, so main recolours the window and its buttons. */
export const WINDOW_THEME = 'app:window-theme';
export const WINDOW_THEMES = ['light', 'dark'] as const;
export type WindowTheme = (typeof WINDOW_THEMES)[number];
/** Renderer → main: main deletes everything Mosaic stores on this machine. */
export const ERASE_ALL = 'app:erase-all';
/** Renderer → main: main closes the window, saving first, and starts Mosaic again. */
export const RELAUNCH = 'app:relaunch';

/**
 * Main → preload: the window's `WindowFrame`, passed as a launch argument so the page draws
 * its top bar to match.
 */
export const WINDOW_FRAME_ARGUMENT = '--mosaic-window-frame=';
/**
 * Main → preload: where to draw each window button, written in `formatWindowButtonLayout`'s
 * form. Main passes it only when the frame is `app-buttons`.
 */
export const WINDOW_BUTTONS_ARGUMENT = '--mosaic-window-buttons=';
/**
 * Main → preload: main passes this when the user asked to always show the window buttons,
 * so Settings can tell whether the open window follows the setting.
 */
export const ALWAYS_SHOW_WINDOW_BUTTONS_ARGUMENT = '--mosaic-always-show-window-buttons';

/** Renderer → main: the window button methods of `window.mosaic.app` use one channel each. */
export const WINDOW_CONTROLS_CHANNELS = {
  minimizeWindow: 'window:minimize',
  toggleMaximizeWindow: 'window:toggle-maximize',
  closeWindow: 'window:close',
  isWindowMaximized: 'window:is-maximized',
} as const satisfies Record<Exclude<keyof MosaicWindowControls, 'onWindowMaximizedChange'>, string>;
/** Main → renderer: the window was maximised (`true`) or restored (`false`). */
export const WINDOW_MAXIMIZED_CHANGE = 'window:maximized-change';
/** Renderer → main: `MosaicFiles` opens the system Save and Open dialogs through these. */
export const FILES_SAVE = 'files:save';
export const FILES_OPEN = 'files:open';

/** Renderer → main: `MosaicBackup` uses one channel per method. */
export const BACKUP_CHANNELS = {
  status: 'backup:status',
  backUpNow: 'backup:back-up-now',
  setFrequency: 'backup:set-frequency',
  chooseFolder: 'backup:choose-folder',
} as const satisfies Record<keyof MosaicBackup, string>;

/** Renderer → main: `MosaicModelProviders` uses one channel per method. */
export const MODEL_PROVIDERS_CHANNELS = {
  usedModels: 'model-providers:used-models',
  ollamaModels: 'model-providers:ollama-models',
  openAiCompatibleModels: 'model-providers:openai-compatible-models',
} as const satisfies Record<keyof MosaicModelProviders, string>;

/** Renderer → main: `MosaicSecrets` uses one channel per method. */
export const SECRETS_CHANNELS = {
  status: 'secrets:status',
  save: 'secrets:save',
  check: 'secrets:check',
  listModels: 'secrets:list-models',
  readSavedModels: 'secrets:read-saved-models',
  remove: 'secrets:remove',
  forgetAll: 'secrets:forget-all',
} as const satisfies Record<keyof MosaicSecrets, string>;

/**
 * Only development builds use this. Main passes `DEV_BUILD_ARGUMENT` to the page, and the
 * preload exposes `MosaicDev` only when it is there.
 */
export const DEV_BUILD_ARGUMENT = '--mosaic-dev';
/** Renderer → main: `MosaicDev` uses one channel per method. */
export const DEV_CHANNELS = {
  readRecent: 'dev:read-recent',
  saveRecent: 'dev:save-recent',
  readSwitches: 'dev:read-switches',
  saveSwitches: 'dev:save-switches',
  readReopenAddress: 'dev:read-reopen-address',
  saveReopenAddress: 'dev:save-reopen-address',
  readMemory: 'dev:read-memory',
  seedLongConversation: 'dev:seed-long-conversation',
  readDataFolder: 'dev:read-data-folder',
  readModelSetup: 'dev:read-model-setup',
} as const satisfies Record<Exclude<keyof MosaicDev, 'onOpenTools'>, string>;
/** Main → renderer: the user chose Develop › Developer tools…. */
export const DEV_OPEN_TOOLS = 'dev:open-tools';
