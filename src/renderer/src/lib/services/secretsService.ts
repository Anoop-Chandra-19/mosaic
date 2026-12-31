import type {
  KeyedProvider,
  ListedModels,
  ModelListing,
  SaveKeyOptions,
} from '@shared/types/secrets';
import { readOr } from './readOr';

/*
 * These functions save, check and remove API keys. Main stores the keys, and no function here
 * returns one. Screens read the saved keys' status from `stores/secretsStore.ts` and their
 * model lists from `stores/modelListStore.ts`, so every screen shows the same thing.
 */
export const secretsService = {
  status: () => window.mosaic.secrets.status(),
  save: (provider: KeyedProvider, key: string, options: SaveKeyOptions) =>
    window.mosaic.secrets.save(provider, key, options),
  check: (provider: KeyedProvider) => window.mosaic.secrets.check(provider),
  remove: (provider: KeyedProvider) => window.mosaic.secrets.remove(provider),
  forgetAll: () => window.mosaic.secrets.forgetAll(),
  /** The chat models the saved key can use. Never rejects. */
  listModels: (provider: KeyedProvider, refresh: boolean) =>
    readOr<ModelListing>(
      () => window.mosaic.secrets.listModels(provider, refresh),
      { ok: false, reason: 'failed', savedList: null },
      'Could not list the models'
    ),
  /** The list main has saved for the provider's key, or null. Never contacts the provider. */
  readSavedModels: (provider: KeyedProvider) =>
    readOr<ListedModels | null>(
      () => window.mosaic.secrets.readSavedModels(provider),
      null,
      'Could not read the saved models'
    ),
};
