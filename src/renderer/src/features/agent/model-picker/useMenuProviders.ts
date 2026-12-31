import { listSetUpProviders } from '@/lib/model-choice/listSetUpProviders';
import { readKeyState } from '@/lib/model-choice/readKeyState';
import { MODEL_PROVIDER_OPTIONS } from '@/lib/modelProviderOptions';
import { findChosenModel, useAgentSettingsStore } from '@/stores/agentSettingsStore';
import {
  useKeyedModelList,
  useOllamaModelList,
  useOpenAiCompatibleModelList,
} from '@/stores/modelListStore';
import { useNextModel } from '@/stores/nextModel';
import { useSecretsStatus } from '@/stores/secretsStore';
import type { ModelProviderId, UsedModel } from '@shared/types/modelProviders';
import type { KeyedProvider, SecretsStatus } from '@shared/types/secrets';
import { readKeyedList, readOllamaList, readServerList, type MenuProvider } from './menuProvider';

/** A `MenuProvider` with a function that requests its model list again. */
export interface RefreshableProvider extends MenuProvider {
  refresh: () => void;
}

function useKeyedProvider(
  id: KeyedProvider,
  status: SecretsStatus | null
): Omit<RefreshableProvider, 'used'> {
  const keyState = readKeyState(id, status);
  // The provider refused this key, so requesting its list again would fail.
  const { answer, isWaiting, refresh } = useKeyedModelList(
    keyState !== 'refused',
    id,
    status?.saved[id]
  );
  return { id, keyState, address: null, list: readKeyedList(keyState, answer, isWaiting), refresh };
}

/**
 * Returns the providers to show in the model menu. These are the providers the user has set up,
 * plus the next message's provider even if it isn't set up. This hook requests their model
 * lists, so only use it while the menu is open.
 */
export function useMenuProviders(usedModels: UsedModel[]): {
  providers: RefreshableProvider[];
  /** The providers that aren't set up. The button at the bottom of the menu names them. */
  notSetUp: ModelProviderId[];
} {
  const provider = useAgentSettingsStore((s) => s.provider);
  const model = useAgentSettingsStore((s) => findChosenModel(s.modelsByProvider, s.provider));
  const ollamaAddress = useAgentSettingsStore((s) => s.ollamaAddress);
  const openAiCompatibleAddress = useAgentSettingsStore((s) => s.openAiCompatibleAddress);
  const { status } = useSecretsStatus();
  const shown = new Set([
    useNextModel().provider,
    ...listSetUpProviders({
      provider,
      model,
      savedKeys: status?.saved ?? {},
      usedModels,
      ollamaAddress,
      openAiCompatibleAddress,
    }),
  ]);

  const openai = useKeyedProvider('openai', status);
  const anthropic = useKeyedProvider('anthropic', status);
  const google = useKeyedProvider('google', status);
  const openrouter = useKeyedProvider('openrouter', status);
  const ollama = useOllamaModelList(shown.has('ollama'), ollamaAddress);
  const server = useOpenAiCompatibleModelList(
    shown.has('openaiCompatible'),
    openAiCompatibleAddress
  );

  const all: Record<ModelProviderId, Omit<RefreshableProvider, 'used'>> = {
    openai,
    anthropic,
    google,
    openrouter,
    ollama: {
      id: 'ollama',
      keyState: 'local',
      address: ollamaAddress,
      list: readOllamaList(ollama.answer, ollama.isWaiting),
      refresh: ollama.refresh,
    },
    openaiCompatible: {
      id: 'openaiCompatible',
      keyState: 'local',
      address: openAiCompatibleAddress,
      list: readServerList(server.answer, server.isWaiting),
      refresh: server.refresh,
    },
  };
  const ids = MODEL_PROVIDER_OPTIONS.map((option) => option.id);
  return {
    providers: ids
      .filter((id) => shown.has(id))
      .map((id) => ({
        ...all[id],
        used: usedModels.filter((used) => used.provider === id).map((used) => used.model),
      })),
    // The user's own server is left out, because most people don't run one.
    notSetUp: ids.filter((id) => !shown.has(id) && id !== 'openaiCompatible'),
  };
}
