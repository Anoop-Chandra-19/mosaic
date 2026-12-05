import { app } from 'electron';

/**
 * Starts Mosaic again once it has quit, for a setting that only a new window can apply.
 * Quitting closes the window, which saves first. An AppImage runs from a temporary mount
 * that is removed when Mosaic quits, so the restart runs the AppImage file itself.
 */
export function relaunchApp(): void {
  const appImageFile = process.env.APPIMAGE;
  app.relaunch(appImageFile ? { execPath: appImageFile } : undefined);
  app.quit();
}
