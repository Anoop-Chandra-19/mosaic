import type { ModelProviderId } from './modelProviders';

/** The providers that need an API key. Ollama and OpenAI-compatible servers don't use one. */
export const KEYED_PROVIDERS = [
  'openai',
  'anthropic',
  'google',
  'openrouter',
] as const satisfies readonly ModelProviderId[];

export type KeyedProvider = (typeof KEYED_PROVIDERS)[number];

export function isKeyedProvider(provider: ModelProviderId): provider is KeyedProvider {
  return (KEYED_PROVIDERS as readonly ModelProviderId[]).includes(provider);
}

/** Exceeds provider key lengths; guards against oversized pastes. */
export const MAX_KEY_LENGTH = 4096;

/**
 * Keys are stored in the OS keychain (Keychain, Credential Manager, or Secret Service),
 * or in main's memory until Mosaic quits. Never in the database or a file.
 */
export type KeyLocation = 'keychain' | 'session';

/** Saved key metadata: storage location, save time, and last successful check. */
export interface SavedKey {
  where: KeyLocation;
  /** Milliseconds since the epoch. */
  savedAt: number;
  /** Null if saved without checking and not checked since. */
  checkedAt: number | null;
  /** Records a provider refusal during a run; cleared when a check passes or a run finishes. */
  refusedAt?: number;
}

export interface SecretsStatus {
  /** Keychain availability, determined on the first attempt to write a key. */
  keychain: 'unknown' | 'available' | 'unavailable';
  saved: Partial<Record<KeyedProvider, SavedKey>>;
}

export interface SaveKeyOptions {
  /** False only for "Save without checking", after the provider couldn't be reached. */
  check: boolean;
  /** Kept in memory only, never in the keychain, and gone when Mosaic closes. */
  forgetOnClose: boolean;
}

/** Check result and updated key status. Never includes the key itself. */
export type KeyCheck =
  | { ok: true; status: SecretsStatus }
  | {
      ok: false;
      /**
       * `refused`: the provider rejected the key. `unreachable`: no response (offline or
       * timed out). `failed`: any other error, with its HTTP status. When checking a saved
       * key only: `no-key` means none is saved; `keychain` means the keychain denied access.
       */
      reason: 'refused' | 'unreachable' | 'failed' | 'no-key' | 'keychain';
      httpStatus?: number;
    };

/** Result of deleting all keys. */
export interface ForgetResult {
  status: SecretsStatus;
  /**
   * Unrecorded keychain entries that could not be deleted and may still exist, left by
   * an earlier install or a database that has since been erased.
   */
  unconfirmed: KeyedProvider[];
}

/** Keys whose deletion "Erase everything" could not confirm; other data is deleted as files. */
export interface EraseResult {
  unconfirmedKeys: KeyedProvider[];
}

/** The models a provider returned for a key. */
export interface ModelList {
  /** The chat models the assistant can use, newest first if the provider gives dates. */
  models: string[];
  /**
   * The chat models that can't call tools. The assistant needs tools, so it can't use them.
   * Only OpenRouter reports this, so the list is empty for other providers.
   */
  withoutTools: string[];
  /**
   * How many of the provider's models are not in `models`. This counts the ones in
   * `withoutTools` and models for embeddings, speech and images.
   */
  hiddenCount: number;
  /** When the list was requested, in milliseconds since the epoch. */
  listedAt: number;
}

export interface ListedModels {
  ok: true;
  list: ModelList;
  /** True if the saved list is old enough that the screen should request a new one. */
  isOutdated: boolean;
}

export type ModelListing =
  | ListedModels
  | {
      ok: false;
      reason: Extract<KeyCheck, { ok: false }>['reason'];
      httpStatus?: number;
      /** The last list saved for this key, which can still be shown, or null if there is none. */
      savedList: ModelList | null;
    };

/**
 * `window.mosaic.secrets`: API keys managed by main. The renderer can submit keys but
 * never read them back; main makes every call that needs a key.
 */
export interface MosaicSecrets {
  /** Returns status without accessing the keychain, so opening Settings never triggers a prompt. */
  status(): Promise<SecretsStatus>;
  /**
   * Checks the key with the provider and saves it only if the check passes; an existing
   * key is preserved until then. Stores it in the keychain, or in memory for the session
   * if forget-on-close is requested or the keychain refuses it.
   */
  save(provider: KeyedProvider, key: string, options: SaveKeyOptions): Promise<KeyCheck>;
  /** Checks a saved key, including one saved without checking. */
  check(provider: KeyedProvider): Promise<KeyCheck>;
  /**
   * Lists the chat models the saved key can use. Main saves each key's last list in the
   * database and returns that one, however old it is. Main contacts the provider only if no
   * list is saved or `refresh` is true. Checking a key also saves its list.
   */
  listModels(provider: KeyedProvider, refresh: boolean): Promise<ModelListing>;
  /**
   * Returns the list saved for the provider's key, or null if there is none. This never
   * contacts the provider or reads the keychain.
   */
  readSavedModels(provider: KeyedProvider): Promise<ListedModels | null>;
  remove(provider: KeyedProvider): Promise<SecretsStatus>;
  /** Deletes all keys from both the keychain and session memory. */
  forgetAll(): Promise<ForgetResult>;
}
