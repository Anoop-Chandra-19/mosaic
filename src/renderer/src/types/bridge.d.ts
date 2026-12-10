import type { MosaicAgent } from '@shared/types/agentBridge';
import type { MosaicBackup } from '@shared/types/backup';
import type { HelpMenuCommand, WindowTheme } from '@shared/ipc/appChannels';
import type { MosaicDbBridge } from '@shared/types/dbBridge';
import type { MosaicDev } from '@shared/types/devTools';
import type { MosaicFiles } from '@shared/types/files';
import type { MosaicModelProviders } from '@shared/types/modelProviders';
import type { EraseResult, MosaicSecrets } from '@shared/types/secrets';
import type { MosaicWindowControls } from '@shared/types/windowControls';
import type { WindowButtonLayout } from '@shared/window/windowButtonLayout';
import type { WindowFrame } from '@shared/window/windowFrame';

declare global {
  interface Window {
    /**
     * The sandboxed preload (`src/preload`) exposes this. It is the renderer's only way to reach
     * main.
     */
    mosaic: {
      platform: string;
      /** Says who draws the title bar and window buttons. It is fixed when the window opens. */
      windowFrame: WindowFrame;
      /** Says where the page draws the window buttons when `windowFrame` is `app-buttons`. */
      windowButtonLayout: WindowButtonLayout;
      /** Says whether the window opened with Settings' "Always show window buttons" on. */
      isAlwaysShowingWindowButtons: boolean;
      db: MosaicDbBridge;
      files: MosaicFiles;
      backup: MosaicBackup;
      secrets: MosaicSecrets;
      modelProviders: MosaicModelProviders;
      agent: MosaicAgent;
      /** Only development builds have this. */
      dev?: MosaicDev;
      app: MosaicWindowControls & {
        /**
         * Deletes the API keys, the database file, and everything the page stored. Reload
         * afterwards: the app then boots empty.
         */
        eraseAll(): Promise<EraseResult>;
        /** Tells main the theme changed, so it recolours the window and its buttons. */
        setWindowTheme(theme: WindowTheme): Promise<void>;
        /** Closes the window, saving first, and starts Mosaic again. */
        relaunch(): Promise<void>;
        /**
         * Called when the window is closing; the close waits (up to 2 s) for it to settle,
         * and asks first when it resolves false: the draft couldn't be saved.
         */
        onFlushRequest(flush: () => Promise<boolean>): void;
        /** Calls `answer` when the user chooses a Help menu item. */
        onHelpMenu(answer: (command: HelpMenuCommand) => void): void;
      };
    };
  }
}

export {};
