import path from 'node:path';
import { app } from 'electron';

// Unpackaged runs (`bun run dev`, `preview`, the e2e tests) are kept apart from an installed
// Mosaic. They keep their data in the repo's gitignored .dev-data/, which `bun run dev:reset`
// wipes; an explicit --user-data-dir (the e2e tests) wins. On Linux they also name
// themselves with an ID of their own.

/**
 * The app ID unpackaged runs give Linux desktops, after the convention for development
 * builds. Installed Mosaic uses `desktopName` from package.json, `dev.anoopchandra.Mosaic`.
 * They need different IDs. With the same ID, launchers and docks think a dev window is the
 * installed app, and focus that window instead of starting Mosaic.
 */
const DEV_DESKTOP_NAME = 'dev.anoopchandra.Mosaic.Devel.desktop';

/** Call this before `ready`. Windows take their Wayland app_id and X11 WM_CLASS from this name. */
export function nameDevAppForLinuxDesktops(): void {
  if (!app.isPackaged && process.platform === 'linux') app.setDesktopName(DEV_DESKTOP_NAME);
}

/** Must run before the single-instance lock, which lives in the profile. */
export function redirectDevProfile(): void {
  if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
    app.setPath('userData', path.join(app.getAppPath(), '.dev-data'));
  }
}

/** Dev and the e2e tests point userData at a profile of their own. */
export function isUserDataRedirected(): boolean {
  return !app.isPackaged || app.commandLine.hasSwitch('user-data-dir');
}
