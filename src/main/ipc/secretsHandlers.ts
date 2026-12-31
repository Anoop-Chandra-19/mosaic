import type { Database } from 'better-sqlite3';
import {
  KEYED_PROVIDERS,
  MAX_KEY_LENGTH,
  type KeyCheck,
  type KeyedProvider,
  type ListedModels,
  type ModelList,
  type ModelListing,
  type MosaicSecrets,
  type SaveKeyOptions,
  type SecretsStatus,
} from '@shared/types/secrets';
import { deleteUnusedModelLists, readModelList, saveModelList } from '../db/modelLists';
import type { ProviderModels } from '../model-providers/model-lists/listModels';
import type { KeyTest } from '../model-providers/model-lists/testApiKey';
import { KeychainError, type ApiKeys } from '../secrets/apiKeys';

/*
 * These functions handle the renderer's `window.mosaic.secrets` calls. This file does not
 * import Electron, so tests can call the functions directly. `registerSecretsHandlers.ts`
 * connects them to IPC. Error messages never include the key.
 */

/** The same functions as `MosaicSecrets`, with `unknown` arguments that each function checks. */
export type SecretsHandlers = {
  [K in keyof MosaicSecrets]: MosaicSecrets[K] extends (...args: infer A) => infer R
    ? (...args: { [I in keyof A]: unknown }) => R
    : never;
};

/** Checks a key with its provider. The key's length and characters are already checked. */
export type TestKey = (provider: KeyedProvider, key: string) => Promise<KeyTest>;

function keyedProvider(value: unknown): KeyedProvider {
  if (!KEYED_PROVIDERS.includes(value as KeyedProvider)) {
    throw new Error('provider must be one that takes an API key');
  }
  return value as KeyedProvider;
}

function apiKey(value: unknown): string {
  const key = typeof value === 'string' ? value.trim() : '';
  if (key === '' || key.length > MAX_KEY_LENGTH || /\s/.test(key)) {
    throw new Error(`key must be 1–${MAX_KEY_LENGTH} characters with no spaces or line breaks`);
  }
  return key;
}

function saveKeyOptions(value: unknown): SaveKeyOptions {
  const options = value as Partial<Record<keyof SaveKeyOptions, unknown>> | null;
  if (typeof options?.check !== 'boolean' || typeof options.forgetOnClose !== 'boolean') {
    throw new Error('options must say whether to check the key and whether to forget it');
  }
  return { check: options.check, forgetOnClose: options.forgetOnClose };
}

type SavedKeyRead =
  | { ok: true; key: string; savedAt: number }
  | { ok: false; reason: 'no-key' | 'keychain' };

/**
 * Deletes the model lists of keys that are no longer saved. An error is only logged, because
 * the change to the key has already succeeded and a list without its key is never used.
 */
export function deleteListsWithoutKey(db: Database | undefined, { saved }: SecretsStatus): void {
  if (!db) return;
  try {
    deleteUnusedModelLists(db, saved);
  } catch (error) {
    console.warn(`Could not delete the model lists of removed keys. ${String(error)}`);
  }
}

/** A saved model list older than this is still shown, while the screen requests a new one. */
const MODEL_LIST_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function createSecretsHandlers(
  keys: ApiKeys,
  testKey: TestKey,
  getDatabase: () => Database | undefined,
  now: () => number = Date.now
): SecretsHandlers {
  const buildList = ({ models, withoutTools, hiddenCount }: ProviderModels): ModelList => ({
    models,
    withoutTools,
    hiddenCount,
    listedAt: now(),
  });

  /** A list dated in the future is outdated too, in case the computer's clock was set back. */
  const isOutdated = ({ listedAt }: ModelList): boolean => {
    const age = now() - listedAt;
    return age < 0 || age >= MODEL_LIST_MAX_AGE_MS;
  };

  /** Reads the list from the database. Reading the keys' status does not touch the keychain. */
  const readSavedListing = async (provider: KeyedProvider): Promise<ListedModels | null> => {
    const key = (await keys.status()).saved[provider];
    const db = getDatabase();
    const list = db && key ? readModelList(db, provider, key.savedAt) : null;
    return list && { ok: true, list, isOutdated: isOutdated(list) };
  };

  /**
   * Saves the list the key saved at `keySavedAt` returned. It saves nothing if that key was
   * removed or replaced during the request. The key and the list still work if the database
   * refuses the write, so that is only logged.
   */
  const saveList = (
    provider: KeyedProvider,
    keySavedAt: number,
    list: ModelList,
    { saved }: SecretsStatus
  ): void => {
    const db = getDatabase();
    if (!db || saved[provider]?.savedAt !== keySavedAt) return;
    try {
      saveModelList(db, provider, keySavedAt, list);
    } catch (error) {
      console.warn(`Could not save the ${provider} model list. ${String(error)}`);
    }
  };

  const deleteUnusedLists = (status: SecretsStatus) => deleteListsWithoutKey(getDatabase(), status);

  const readSavedKey = async (provider: KeyedProvider): Promise<SavedKeyRead> => {
    const saved = (await keys.status()).saved[provider];
    if (!saved) return { ok: false, reason: 'no-key' };
    let key: string | undefined;
    try {
      key = await keys.read(provider);
    } catch (error) {
      if (error instanceof KeychainError) return { ok: false, reason: 'keychain' };
      throw error;
    }
    if (key === undefined) return { ok: false, reason: 'no-key' };
    return { ok: true, key, savedAt: saved.savedAt };
  };

  return {
    status: () => keys.status(),

    save: async (provider, key, options): Promise<KeyCheck> => {
      const checked = keyedProvider(provider);
      const secret = apiKey(key);
      const { check, forgetOnClose } = saveKeyOptions(options);
      if (!check) {
        const status = await keys.save(checked, secret, { forgetOnClose, checked: false });
        deleteUnusedLists(status);
        return { ok: true, status };
      }
      // The new key replaces the saved one only after it passes the check.
      const test = await testKey(checked, secret);
      if (!test.ok) return test;
      const status = await keys.save(checked, secret, { forgetOnClose, checked: true });
      const savedAt = status.saved[checked]?.savedAt;
      if (savedAt !== undefined) saveList(checked, savedAt, buildList(test), status);
      return { ok: true, status };
    },

    check: async (provider): Promise<KeyCheck> => {
      const checked = keyedProvider(provider);
      const saved = await readSavedKey(checked);
      if (!saved.ok) return saved;
      const test = await testKey(checked, saved.key);
      if (!test.ok) return test;
      const list = buildList(test);
      const status = await keys.markChecked(checked, saved.savedAt);
      saveList(checked, saved.savedAt, list, status);
      return { ok: true, status };
    },

    listModels: async (provider, refresh): Promise<ModelListing> => {
      const checked = keyedProvider(provider);
      if (typeof refresh !== 'boolean') throw new Error('refresh must be true or false');
      // The database is read first, because reading the key can make the keychain ask the user
      // for permission.
      const savedListing = await readSavedListing(checked);
      if (savedListing && !refresh) return savedListing;
      const savedList = savedListing?.list ?? null;
      const saved = await readSavedKey(checked);
      if (!saved.ok) return { ...saved, savedList };
      const test = await testKey(checked, saved.key);
      if (!test.ok) return { ...test, savedList };
      const list = buildList(test);
      saveList(checked, saved.savedAt, list, await keys.status());
      return { ok: true, list, isOutdated: false };
    },

    readSavedModels: async (provider) => readSavedListing(keyedProvider(provider)),

    remove: async (provider) => {
      const status = await keys.remove(keyedProvider(provider));
      deleteUnusedLists(status);
      return status;
    },

    forgetAll: async () => {
      const result = await keys.forgetAll();
      deleteUnusedLists(result.status);
      return result;
    },
  };
}
