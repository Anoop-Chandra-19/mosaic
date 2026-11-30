/**
 * Whether the app draws its own title bar on this platform (`process.platform`).
 *
 * Windows and macOS: yes. The top bar is the title bar, with the window buttons on top of
 * it (drawn by Electron on Windows, by the system on macOS).
 * Linux: no. Electron's buttons wouldn't match the window manager's, and many window
 * managers (tiling ones especially) show no title bar at all. The native frame lets the
 * window manager decide.
 *
 * Main uses this when it opens the window, and the renderer when it makes the top bar
 * draggable, so both always agree.
 */
export function hasCustomTitleBar(platform: string): boolean {
  return platform === 'win32' || platform === 'darwin';
}
