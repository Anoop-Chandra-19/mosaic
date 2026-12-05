import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { RELAUNCH, WINDOW_CONTROLS_CHANNELS } from '@shared/ipc/appChannels';
import type { MosaicWindowControls } from '@shared/types/windowControls';
import { relaunchApp } from '../window/relaunchApp';

type WindowRequest = Exclude<keyof MosaicWindowControls, 'onWindowMaximizedChange'>;

/** What each request does to the window that sent it. None takes an argument. */
const WINDOW_REQUESTS: Record<WindowRequest, (win: BrowserWindow) => unknown> = {
  minimizeWindow: (win) => win.minimize(),
  toggleMaximizeWindow: (win) => (win.isMaximized() ? win.unmaximize() : win.maximize()),
  closeWindow: (win) => win.close(),
  isWindowMaximized: (win) => win.isMaximized(),
};

/**
 * Handles the requests from Mosaic's own window buttons on Linux, and the restart request
 * that switches title bars. Only the app's own page may send them.
 */
export function registerWindowControlsHandlers(
  isAppFrame: (event: IpcMainInvokeEvent) => boolean
): void {
  for (const request of Object.keys(WINDOW_REQUESTS) as WindowRequest[]) {
    ipcMain.handle(WINDOW_CONTROLS_CHANNELS[request], (event) => {
      refuseOtherFrames(event, isAppFrame, request);
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win) throw new Error(`Found no window for the "${request}" window request`);
      return WINDOW_REQUESTS[request](win);
    });
  }
  ipcMain.handle(RELAUNCH, (event) => {
    refuseOtherFrames(event, isAppFrame, 'relaunch');
    relaunchApp();
  });
}

function refuseOtherFrames(
  event: IpcMainInvokeEvent,
  isAppFrame: (event: IpcMainInvokeEvent) => boolean,
  request: string
): void {
  if (!isAppFrame(event)) {
    throw new Error(`Refused the "${request}" window request from ${event.senderFrame?.url}`);
  }
}
