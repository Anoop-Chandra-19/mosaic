import { useEffect } from 'react';
import { readKeyState } from '@/lib/model-choice/readKeyState';
import { findChosenModel, useAgentSettingsStore } from '@/stores/agentSettingsStore';
import { loadSavedModelList, useCachedModelList } from '@/stores/modelListStore';
import { useSecretsStore } from '@/stores/secretsStore';
import type { ModelProviderId } from '@shared/types/modelProviders';
import { isKeyedProvider, type SecretsStatus } from '@shared/types/secrets';
import { findModelProblem, type ModelProblem } from './findModelProblem';
import { readKeyedList, readOllamaList, readServerList, type MenuProvider } from './menuProvider';

/** Returns the selected provider with its cached or saved model list. Sends no requests. */
function useKnownProvider(
  provider: ModelProviderId,
  status: SecretsStatus | null
): Pick<MenuProvider, 'keyState' | 'address' | 'list'> {
  const ollamaAddress = useAgentSettingsStore((s) => s.ollamaAddress);
  const serverAddress = useAgentSettingsStore((s) => s.openAiCompatibleAddress);
  const keyedProvider = isKeyedProvider(provider) ? provider : null;
  const savedAt = keyedProvider && status?.saved[keyedProvider]?.savedAt;

  useEffect(() => {
    if (keyedProvider && savedAt) void loadSavedModelList(keyedProvider, String(savedAt));
  }, [keyedProvider, savedAt]);

  const keyed = useCachedModelList(keyedProvider ?? 'openai', String(savedAt));
  const ollama = useCachedModelList('ollama', ollamaAddress);
  const server = useCachedModelList('openaiCompatible', serverAddress);
  const keyState = readKeyState(provider, status);
  if (provider === 'ollama') {
    return { keyState, address: ollamaAddress, list: readOllamaList(ollama, false) };
  }
  if (provider === 'openaiCompatible') {
    return { keyState, address: serverAddress, list: readServerList(server, false) };
  }
  return { keyState, address: null, list: readKeyedList(keyState, keyed, false) };
}

/** Returns the reason the chosen model can't run, or null if no problem is known. */
export function useModelProblem(): ModelProblem | null {
  const provider = useAgentSettingsStore((s) => s.provider);
  const model = useAgentSettingsStore((s) => findChosenModel(s.modelsByProvider, s.provider));
  const status = useSecretsStore((s) => s.status);
  const known = useKnownProvider(provider, status);
  return model === null ? null : findModelProblem(known, model);
}
