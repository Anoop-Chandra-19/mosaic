/**
 * A window frame says who draws the window's title bar and its buttons (minimise, maximise,
 * close):
 * - `system-title-bar`: the desktop draws its own title bar and buttons above the app. Linux
 *   uses it when the user turns on "Use the system title bar".
 * - `system-buttons`: the app's top bar is the title bar and the system's buttons sit on it.
 *   Electron draws them on Windows; macOS keeps its own traffic lights.
 * - `app-buttons`: the app's top bar is the title bar and the app draws the buttons in it.
 *   This is Linux's default, because Electron's own buttons there match no desktop's look.
 */
export const WINDOW_FRAMES = ['system-title-bar', 'system-buttons', 'app-buttons'] as const;
export type WindowFrame = (typeof WINDOW_FRAMES)[number];

/**
 * Returns the frame for a new window on `platform` (`process.platform`). Main decides when it opens
 * the window and passes the answer to the page, so both always agree: a change to the
 * setting takes effect in the next window.
 */
export function chooseWindowFrame(platform: string, shouldUseSystemTitleBar: boolean): WindowFrame {
  if (platform === 'win32' || platform === 'darwin') return 'system-buttons';
  if (platform === 'linux' && !shouldUseSystemTitleBar) return 'app-buttons';
  return 'system-title-bar';
}
