import { MODEL_PROVIDER_OPTION_BY_ID } from '@/lib/modelProviderOptions';
import { findChosenModel, useAgentSettingsStore } from '@/stores/agentSettingsStore';

export interface ChosenModel {
  providerLabel: string;
  /** Null until the user chooses a model for this provider. */
  model: string | null;
}

/** Returns the provider and model from Settings, which the next run will use. */
export function useChosenModel(): ChosenModel {
  const provider = useAgentSettingsStore((s) => s.provider);
  const model = useAgentSettingsStore((s) => findChosenModel(s.modelsByProvider, s.provider));
  return { providerLabel: MODEL_PROVIDER_OPTION_BY_ID[provider].label, model };
}
