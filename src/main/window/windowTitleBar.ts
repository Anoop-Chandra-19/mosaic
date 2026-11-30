import type { BrowserWindow, BrowserWindowConstructorOptions } from 'electron';
import type { WindowTheme } from '@shared/ipc/appChannels';
import { hasCustomTitleBar } from '@shared/window/hasCustomTitleBar';

/*
 * The window's title bar options and colours. On Windows and macOS the system title bar is
 * hidden and the app's top bar replaces it, with the window buttons on top of it:
 * - Windows: Electron draws minimise, maximise and close itself, copying the Windows style,
 *   so we choose their colours.
 * - macOS: the traffic lights are the system's own buttons; we only position them.
 * Linux keeps the native frame (see `hasCustomTitleBar`).
 */

/**
 * The top bar is 50px tall including its 1px bottom border. The buttons are 1px shorter so
 * the border shows under them.
 */
const WINDOW_BUTTONS_HEIGHT_PX = 49;

/** Where macOS puts the traffic lights: centred in the top bar's height. */
const TRAFFIC_LIGHTS_POSITION = { x: 16, y: 17 };

/**
 * The window's colours in each theme, copied from the theme tokens in the renderer's
 * `index.css`: `--background` for the window and its buttons, `--ink-soft` for the button
 * symbols. macOS colours the traffic lights itself.
 */
const WINDOW_COLORS: Record<WindowTheme, { background: string; symbols: string }> = {
  light: { background: '#ffffff', symbols: '#3c3c42' },
  dark: { background: '#09090b', symbols: '#c3c3c9' },
};

/** Options for a new window in `theme`. */
export function buildTitleBarOptions(theme: WindowTheme): BrowserWindowConstructorOptions {
  const colors = WINDOW_COLORS[theme];
  // Shown before the page loads, so the window never flashes the other theme.
  const background = { backgroundColor: colors.background };
  if (!hasCustomTitleBar(process.platform)) return background;
  return {
    ...background,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: colors.background,
      symbolColor: colors.symbols,
      height: WINDOW_BUTTONS_HEIGHT_PX,
    },
    ...(process.platform === 'darwin' && { trafficLightPosition: TRAFFIC_LIGHTS_POSITION }),
  };
}

/** Recolours an open window when the user switches theme. */
export function applyWindowTheme(win: BrowserWindow, theme: WindowTheme): void {
  const colors = WINDOW_COLORS[theme];
  win.setBackgroundColor(colors.background);
  // Only Windows has button colours to change: macOS colours its own, Linux has none of ours.
  if (process.platform !== 'win32') return;
  win.setTitleBarOverlay({
    color: colors.background,
    symbolColor: colors.symbols,
    height: WINDOW_BUTTONS_HEIGHT_PX,
  });
}
