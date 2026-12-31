import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  DEFAULT_OLLAMA_ADDRESS,
  DEFAULT_OPENAI_COMPATIBLE_ADDRESS,
} from '@shared/model-providers/serverAddress';
import { MODEL_PROVIDER_OPTION_BY_ID } from '@/lib/modelProviderOptions';
import { settingsStorage } from '@/lib/services/settingsStorage';
import type { ModelProviderId } from '@shared/types/modelProviders';
import { AGENT_SETTINGS_KEY } from '@shared/types/settingKeys';

/**
 * The model the user chose for each provider. A provider is missing until the user chooses one.
 * Mosaic doesn't suggest models, because a suggestion goes out of date as providers release
 * new ones.
 */
export type ModelsByProvider = Partial<Record<ModelProviderId, string>>;

/**
 * The provider and model that a new conversation starts with, and the model chosen for each
 * other provider. A conversation with a run uses its own model instead (`nextModel`).
 */
export interface ModelChoice {
  provider: ModelProviderId;
  modelsByProvider: ModelsByProvider;
}

const DEFAULT_AGENT_SETTINGS = {
  enabled: false,
  provider: 'openai' as ModelProviderId,
  modelsByProvider: {} as ModelsByProvider,
  /** The address of the Ollama server. The default is this computer. */
  ollamaAddress: DEFAULT_OLLAMA_ADDRESS,
  /** The context window for Ollama's models, or null to use Ollama's own setting. */
  ollamaContextTokens: null as number | null,
  openAiCompatibleAddress: DEFAULT_OPENAI_COMPATIBLE_ADDRESS,
};

export const isKnownProvider = (value: unknown): value is ModelProviderId =>
  typeof value === 'string' && Object.hasOwn(MODEL_PROVIDER_OPTION_BY_ID, value);

/** Returns the model chosen for the provider, or null if the user hasn't chosen one. */
export const findChosenModel = (
  models: ModelsByProvider,
  provider: ModelProviderId
): string | null => models[provider]?.trim() || null;

/** Reads the stored models, leaving out providers this version of Mosaic doesn't have. */
function readStoredModels(stored: unknown): ModelsByProvider {
  const models: ModelsByProvider = {};
  if (typeof stored !== 'object' || stored === null) return models;
  for (const [provider, model] of Object.entries(stored)) {
    if (isKnownProvider(provider) && typeof model === 'string') models[provider] = model;
  }
  return models;
}

interface AgentSettingsState {
  enabled: boolean;
  provider: ModelProviderId;
  modelsByProvider: ModelsByProvider;
  ollamaAddress: string;
  ollamaContextTokens: number | null;
  openAiCompatibleAddress: string;
  setEnabled: (enabled: boolean) => void;
  /** Takes an address already checked with `normalizeOllamaAddress`. */
  setOllamaAddress: (address: string) => void;
  setOllamaContextTokens: (tokens: number | null) => void;
  /** Takes an address already checked with `normalizeOpenAiCompatibleAddress`. */
  setOpenAiCompatibleAddress: (address: string) => void;
  setProvider: (provider: ModelProviderId) => void;
  setModelForProvider: (provider: ModelProviderId, model: string) => void;
  setModelForActiveProvider: (model: string) => void;
  /**
   * Switches to the provider and its model in one change, so a run that starts now can't read
   * the new provider with its previous model.
   */
  chooseModel: (provider: ModelProviderId, model: string) => void;
  /** Puts back an earlier choice, including the model each provider had then. */
  restoreModelChoice: (choice: ModelChoice) => void;
}

export const useAgentSettingsStore = create<AgentSettingsState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_AGENT_SETTINGS,
      setEnabled: (enabled) => set({ enabled }),
      setOllamaAddress: (ollamaAddress) => set({ ollamaAddress }),
      setOllamaContextTokens: (ollamaContextTokens) => set({ ollamaContextTokens }),
      setOpenAiCompatibleAddress: (openAiCompatibleAddress) => set({ openAiCompatibleAddress }),
      setProvider: (provider) => set({ provider }),
      setModelForProvider: (provider, model) =>
        set((state) => ({
          modelsByProvider: {
            ...state.modelsByProvider,
            [provider]: model,
          },
        })),
      setModelForActiveProvider: (model) => {
        const provider = get().provider;
        set((state) => ({
          modelsByProvider: {
            ...state.modelsByProvider,
            [provider]: model,
          },
        }));
      },
      chooseModel: (provider, model) =>
        set((state) => ({
          provider,
          modelsByProvider: { ...state.modelsByProvider, [provider]: model },
        })),
      restoreModelChoice: ({ provider, modelsByProvider }) => set({ provider, modelsByProvider }),
    }),
    {
      name: AGENT_SETTINGS_KEY,
      storage: createJSONStorage(() => settingsStorage),
      // A provider this build doesn't have (one renamed or removed) falls back to the default.
      merge: (persisted, current) => {
        const stored = (persisted ?? {}) as Partial<Record<keyof AgentSettingsState, unknown>>;
        return {
          ...current,
          ...(stored as Partial<AgentSettingsState>),
          provider: isKnownProvider(stored.provider) ? stored.provider : current.provider,
          modelsByProvider: readStoredModels(stored.modelsByProvider),
        };
      },
      // Hydrated by `hydrateStores` once boot has loaded the settings.
      skipHydration: true,
    }
  )
);
