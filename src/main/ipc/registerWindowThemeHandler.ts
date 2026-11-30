import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { WINDOW_THEME } from '@shared/ipc/appChannels';
import { applyWindowTheme } from '../window/windowTitleBar';
import { validateWindowTheme } from './windowThemeHandlers';

/** Recolour the window when the app's own page reports a theme change. */
export function registerWindowThemeHandler(
  isAppFrame: (event: IpcMainInvokeEvent) => boolean
): void {
  ipcMain.handle(WINDOW_THEME, (event, theme: unknown) => {
    if (!isAppFrame(event)) {
      throw new Error(`Refused window theme from ${event.senderFrame?.url}`);
    }
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) applyWindowTheme(win, validateWindowTheme(theme));
  });
}
