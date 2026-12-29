import { app } from 'electron';
import { closeAppDatabase, getAppDatabase, openAppDatabaseOrQuit } from './db/appDatabase';
import { devLogStep } from './dev/devLog';
import { isDevLogWanted, startDevLog } from './dev/startDevLog';
import { nameDevAppForLinuxDesktops, redirectDevProfile } from './devProfile';
import { registerAgentHandlers } from './ipc/registerAgentHandlers';
import { registerBackupHandlers } from './ipc/registerBackupHandlers';
import { registerDbHandlers } from './ipc/registerDbHandlers';
import { registerDevHandlers } from './ipc/registerDevHandlers';
import { registerEraseHandler } from './ipc/registerEraseHandler';
import { registerFileHandlers } from './ipc/registerFileHandlers';
import { registerModelProviderHandlers } from './ipc/registerModelProviderHandlers';
import { registerSecretsHandlers } from './ipc/registerSecretsHandlers';
import { registerWindowControlsHandlers } from './ipc/registerWindowControlsHandlers';
import { registerWindowThemeHandler } from './ipc/registerWindowThemeHandler';
import { createAppApiKeys } from './secrets/appApiKeys';
import { setAppMenu } from './window/appMenu';
import { isAppFrame } from './window/appPage';
import { openAppWindow } from './window/appWindow';
import {
  focusExistingWindowOnSecondLaunch,
  quitOnceWindowsClose,
  reopenWindowOnActivate,
} from './window/windowLifecycle';

// This is main's entry point. It runs the boot sequence and defines nothing itself. The
// database is in `db/appDatabase`, the IPC handlers in `ipc/`, and the window in `window/`.

redirectDevProfile();
nameDevAppForLinuxDesktops();
if (isDevLogWanted()) startDevLog();

// Only one instance may run. SQLite has a single writer, and a second instance writing the
// same data would conflict with the first.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  focusExistingWindowOnSecondLaunch();
  quitOnceWindowsClose();
  app.on('will-quit', closeAppDatabase);

  void app.whenReady().then(() => {
    if (!devLogStep('main', 'database opened', openAppDatabaseOrQuit)) return;
    const apiKeys = createAppApiKeys();
    registerDbHandlers(getAppDatabase, isAppFrame);
    registerFileHandlers(isAppFrame);
    registerBackupHandlers(getAppDatabase, isAppFrame);
    registerModelProviderHandlers(getAppDatabase, isAppFrame);
    registerSecretsHandlers(apiKeys, getAppDatabase, isAppFrame);
    const readDevSwitches = app.isPackaged ? null : registerDevHandlers(isAppFrame);
    const agentRuns = registerAgentHandlers(getAppDatabase, apiKeys, isAppFrame, readDevSwitches);
    registerEraseHandler(apiKeys, agentRuns, isAppFrame);
    registerWindowThemeHandler(isAppFrame);
    registerWindowControlsHandlers(isAppFrame);
    setAppMenu();
    void openAppWindow();
    reopenWindowOnActivate();
  });
}
