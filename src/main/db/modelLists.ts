import type { Database } from 'better-sqlite3';
import {
  KEYED_PROVIDERS,
  type KeyedProvider,
  type ModelList,
  type SecretsStatus,
} from '@shared/types/secrets';
import { buildModelListKey } from '@shared/types/settingKeys';
import { getMainSetting, removeMainSetting, setMainSetting } from './settings';

/*
 * Stores the last model list each API key's provider returned, so Mosaic doesn't need to
 * contact the provider every time it starts. Each provider's list is one of main's settings.
 * The key itself is never stored here.
 */

interface StoredModelList {
  /** When the list's key was saved. If the saved key has another time, the key was replaced. */
  keySavedAt: number;
  list: ModelList;
}

function readStoredList(db: Database, provider: KeyedProvider): StoredModelList | null {
  const value = getMainSetting(db, buildModelListKey(provider));
  return value === null ? null : (JSON.parse(value) as StoredModelList);
}

/** Returns the list stored for the key saved at `keySavedAt`, or null if there is none. */
export function readModelList(
  db: Database,
  provider: KeyedProvider,
  keySavedAt: number
): ModelList | null {
  const stored = readStoredList(db, provider);
  return stored?.keySavedAt === keySavedAt ? stored.list : null;
}

/** Stores the list for the key saved at `keySavedAt`, replacing the provider's previous list. */
export function saveModelList(
  db: Database,
  provider: KeyedProvider,
  keySavedAt: number,
  list: ModelList
): void {
  const stored: StoredModelList = { keySavedAt, list };
  setMainSetting(db, buildModelListKey(provider), JSON.stringify(stored));
}

/** Deletes every list whose key is not in `savedKeys`, because it was removed or replaced. */
export function deleteUnusedModelLists(db: Database, savedKeys: SecretsStatus['saved']): void {
  db.transaction(() => {
    for (const provider of KEYED_PROVIDERS) {
      const stored = readStoredList(db, provider);
      if (stored && stored.keySavedAt !== savedKeys[provider]?.savedAt) {
        removeMainSetting(db, buildModelListKey(provider));
      }
    }
  })();
}
