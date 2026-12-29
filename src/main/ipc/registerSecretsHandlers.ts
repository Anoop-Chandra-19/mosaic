import type { Database } from 'better-sqlite3';
import { ipcMain, net, type IpcMainInvokeEvent } from 'electron';
import type { MosaicSecrets } from '@shared/types/secrets';
import { SECRETS_CHANNELS } from '@shared/ipc/appChannels';
import { testApiKey } from '../model-providers/model-lists/testApiKey';
import type { ApiKeys } from '../secrets/apiKeys';
import { createSecretsHandlers, deleteListsWithoutKey } from './secretsHandlers';

/** Answers the preload's `secrets:*` calls, from the app's own page only. */
export function registerSecretsHandlers(
  apiKeys: ApiKeys,
  getDatabase: () => Database | undefined,
  isAppFrame: (event: IpcMainInvokeEvent) => boolean
): void {
  // A key the user asked Mosaic to forget on close is gone at the next launch, but its model
  // list is still in the database, so it is deleted here.
  void apiKeys.status().then((status) => deleteListsWithoutKey(getDatabase(), status));
  const handlers = createSecretsHandlers(
    apiKeys,
    (provider, key) => testApiKey(provider, key, net.fetch),
    getDatabase
  );
  for (const [method, channel] of Object.entries(SECRETS_CHANNELS)) {
    const handler = handlers[method as keyof MosaicSecrets] as (...args: unknown[]) => unknown;
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (!isAppFrame(event)) throw new Error(`Refused ${channel} from ${event.senderFrame?.url}`);
      return handler(...args);
    });
  }
}
