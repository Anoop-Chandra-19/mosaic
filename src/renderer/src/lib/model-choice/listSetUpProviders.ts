import {
  DEFAULT_OLLAMA_ADDRESS,
  DEFAULT_OPENAI_COMPATIBLE_ADDRESS,
} from '@shared/model-providers/serverAddress';
import type { ModelProviderId, UsedModel } from '@shared/types/modelProviders';
import { isKeyedProvider, type SecretsStatus } from '@shared/types/secrets';
import { MODEL_PROVIDER_OPTIONS } from '@/lib/modelProviderOptions';

export interface ProviderSetup {
  /** The provider chosen in Settings. */
  provider: ModelProviderId;
  /** The model chosen for that provider, or null if none is chosen. */
  model: string | null;
  savedKeys: SecretsStatus['saved'];
  usedModels: UsedModel[];
  ollamaAddress: string;
  openAiCompatibleAddress: string;
}

/**
 * Lists the providers the user has set up. This looks only at what Mosaic has stored and
 * contacts nothing. A provider that needs a key is set up once a key is saved. Ollama and an
 * OpenAI-compatible server have no key, so they count if the user chose a model on them, a run
 * has used them, or their address was changed.
 */
export function listSetUpProviders(setup: ProviderSetup): ModelProviderId[] {
  const hasChangedAddress = {
    ollama: setup.ollamaAddress !== DEFAULT_OLLAMA_ADDRESS,
    openaiCompatible: setup.openAiCompatibleAddress !== DEFAULT_OPENAI_COMPATIBLE_ADDRESS,
  };
  const isSetUp = (id: ModelProviderId): boolean => {
    if (isKeyedProvider(id)) return setup.savedKeys[id] !== undefined;
    return (
      hasChangedAddress[id] ||
      (setup.provider === id && setup.model !== null) ||
      setup.usedModels.some((used) => used.provider === id)
    );
  };
  return MODEL_PROVIDER_OPTIONS.map((option) => option.id).filter(isSetUp);
}
