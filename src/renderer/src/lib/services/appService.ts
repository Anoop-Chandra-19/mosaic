import type { HelpMenuCommand, WindowTheme } from '@shared/ipc/appChannels';
import { readOr } from './readOr';

/* This service sends the window's requests to main: closing, the Help menu, the window theme,
   Mosaic's own window buttons on Linux, restarting, and Erase. */

/**
 * Returns an error logger for a window button's request. A failed request leaves the window
 * as it was, which the user can see, so the failure is only logged.
 */
function logWindowButtonFailure(request: string) {
  return (error: unknown) => {
    console.error(`The window did not ${request}`, error);
  };
}

export const appService = {
  /** Main asks before the window closes. The page answers once its pending saves have finished. */
  onFlushRequest: (flush: () => Promise<boolean>) => window.mosaic.app.onFlushRequest(flush),
  onHelpMenu: (answer: (command: HelpMenuCommand) => void) => window.mosaic.app.onHelpMenu(answer),
  /**
   * Recolours the window and its buttons for the theme. If this fails they keep the old
   * colours, which is minor, so the error is only logged.
   */
  setWindowTheme: (theme: WindowTheme) =>
    window.mosaic.app.setWindowTheme(theme).catch((error: unknown) => {
      console.error('Could not repaint the window in the theme the page switched to', error);
    }),
  minimizeWindow: () =>
    window.mosaic.app.minimizeWindow().catch(logWindowButtonFailure('minimise')),
  toggleMaximizeWindow: () =>
    window.mosaic.app.toggleMaximizeWindow().catch(logWindowButtonFailure('maximise or restore')),
  closeWindow: () => window.mosaic.app.closeWindow().catch(logWindowButtonFailure('close')),
  isWindowMaximized: () =>
    readOr(
      () => window.mosaic.app.isWindowMaximized(),
      false,
      'Could not read whether the window is maximised'
    ),
  onWindowMaximizedChange: (onChange: (isMaximized: boolean) => void) =>
    window.mosaic.app.onWindowMaximizedChange(onChange),
  /** Closes the window, saving first, and starts Mosaic again. */
  relaunch: () => window.mosaic.app.relaunch(),
  /** Main forgets the keys first, then deletes the database. */
  eraseAll: () => window.mosaic.app.eraseAll(),
};
