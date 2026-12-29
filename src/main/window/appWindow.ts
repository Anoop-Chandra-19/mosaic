import { app, BrowserWindow, nativeTheme, screen, shell } from 'electron';
import {
  ALWAYS_SHOW_WINDOW_BUTTONS_ARGUMENT,
  DEV_BUILD_ARGUMENT,
  WINDOW_BUTTONS_ARGUMENT,
  WINDOW_FRAME_ARGUMENT,
  type WindowTheme,
} from '@shared/ipc/appChannels';
import { UI_SETTINGS_KEY } from '@shared/types/settingKeys';
import { formatWindowButtonLayout } from '@shared/window/windowButtonLayout';
import { chooseWindowFrame, type WindowFrame } from '@shared/window/windowFrame';
import appIconFile from '@assets/icon.png?asset';
import { getAppDatabase } from '../db/appDatabase';
import { getRendererSetting } from '../db/settings';
import { loadAppPage, PRELOAD_FILE } from './appPage';
import { flushBeforeClose } from './flushBeforeClose';
import { readDesktopButtonLayout } from './button-layout/readDesktopButtonLayout';
import { forwardMaximizedChanges } from './forwardMaximizedChanges';
import { buildTitleBarOptions } from './windowTitleBar';

/** Links the user clicks open outside the app. Nothing else may navigate the window. */
const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

function openExternally(url: string): void {
  if (EXTERNAL_PROTOCOLS.has(new URL(url).protocol)) void shell.openExternal(url);
}

/**
 * Returns the renderer's stored interface settings, read from Zustand's `{ state }` wrapper. It
 * returns an empty object if none are stored or they can't be parsed. Main uses them to open
 * the window as the user left it.
 */
function readStoredUiState(storedUiSetting: string | null): Record<string, unknown> {
  try {
    const state: unknown = JSON.parse(storedUiSetting || '{}')?.state;
    return typeof state === 'object' && state !== null ? (state as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Returns the theme a new window opens in. After that, the renderer reports each change. */
function chooseWindowTheme(storedTheme: unknown): WindowTheme {
  if (storedTheme === 'light') return 'light';
  if (storedTheme === 'system') return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  return 'dark';
}

/**
 * Opens the app window with the theme and title bar the renderer stored. On Linux it first
 * reads the desktop's button layout, so the page draws the buttons in the right place from
 * its first paint.
 */
export async function openAppWindow(): Promise<BrowserWindow> {
  const db = getAppDatabase();
  const uiState = readStoredUiState(db ? getRendererSetting(db, UI_SETTINGS_KEY) : null);
  const frame = chooseWindowFrame(process.platform, uiState.shouldUseSystemTitleBar === true);
  const pageArguments = [`${WINDOW_FRAME_ARGUMENT}${frame}`];
  const shouldAlwaysShowButtons = uiState.shouldAlwaysShowWindowButtons === true;
  if (shouldAlwaysShowButtons) pageArguments.push(ALWAYS_SHOW_WINDOW_BUTTONS_ARGUMENT);
  if (frame === 'app-buttons') {
    const buttonLayout = await readDesktopButtonLayout(shouldAlwaysShowButtons);
    pageArguments.push(`${WINDOW_BUTTONS_ARGUMENT}${formatWindowButtonLayout(buttonLayout)}`);
  }
  if (!app.isPackaged) pageArguments.push(DEV_BUILD_ARGUMENT);
  return createWindow(chooseWindowTheme(uiState.theme), frame, pageArguments);
}

function createWindow(
  theme: WindowTheme,
  frame: WindowFrame,
  pageArguments: string[]
): BrowserWindow {
  // The size comes from the display, not fixed pixels. The minimum keeps the editor usable.
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  const win = new BrowserWindow({
    width: Math.max(1024, Math.round(width * 0.8)),
    height: Math.max(700, Math.round(height * 0.85)),
    minWidth: 720,
    minHeight: 540,
    show: false,
    title: 'Mosaic',
    // This sets the taskbar and window icon on Windows and Linux. The installed app also has
    // it built in. macOS takes the icon from the app bundle only.
    icon: appIconFile,
    ...buildTitleBarOptions(theme, frame),
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_FILE,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
      // These arguments tell the page what it needs before its first paint. `appChannels.ts`
      // describes each one.
      additionalArguments: pageArguments,
    },
  });

  win.once('ready-to-show', () => win.show());
  flushBeforeClose(win);
  if (frame === 'app-buttons') forwardMaximizedChanges(win);

  // The window opens no popups, because a child window would inherit the preload. Links
  // open in the browser instead.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternally(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (url === win.webContents.getURL()) return;
    event.preventDefault();
    openExternally(url);
  });

  loadAppPage(win);
  return win;
}
