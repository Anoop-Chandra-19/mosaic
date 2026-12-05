import type { BrowserWindow } from 'electron';
import { WINDOW_MAXIMIZED_CHANGE } from '@shared/ipc/appChannels';

/**
 * Tells the page whenever the window is maximised or restored, whether by a button, a double
 * click on the top bar, or the desktop. On Linux, Mosaic's own maximise button uses this to
 * switch to Restore.
 */
export function forwardMaximizedChanges(win: BrowserWindow): void {
  const send = () => {
    if (!win.webContents.isDestroyed()) {
      win.webContents.send(WINDOW_MAXIMIZED_CHANGE, win.isMaximized());
    }
  };
  win.on('maximize', send);
  win.on('unmaximize', send);
}
