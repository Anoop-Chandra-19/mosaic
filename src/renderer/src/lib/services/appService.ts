import type { HelpMenuCommand, WindowTheme } from '@shared/ipc/appChannels';

/* The window's requests to main: closing, the Help menu, the window theme, and Erase. */
export const appService = {
  /** Main asks before the window closes; answer once pending saves have landed. */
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
  /** Main forgets the keys first, then deletes the database. */
  eraseAll: () => window.mosaic.app.eraseAll(),
};
