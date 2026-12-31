import type {
  ModelProviderId,
  OllamaModels,
  OpenAiCompatibleModels,
  UsedModel,
} from '@shared/types/modelProviders';
import { readOr } from './readOr';

/*
 * These functions list the models on the user's own servers and the models used before. The
 * models an API key can use come from `secretsService.listModels`.
 */
export const modelsService = {
  /** The chat models pulled into the Ollama at `address`. Never rejects. */
  ollamaModels: (address: string) =>
    readOr<OllamaModels>(
      () => window.mosaic.modelProviders.ollamaModels(address),
      { ok: false, reason: 'failed' },
      'Could not list Ollama models'
    ),
  /** The models the OpenAI-compatible server at `address` lists. Never rejects. */
  openAiCompatibleModels: (address: string) =>
    readOr<OpenAiCompatibleModels>(
      () => window.mosaic.modelProviders.openAiCompatibleModels(address),
      { ok: false, reason: 'failed' },
      'Could not list the server’s models'
    ),
  /** Every model used in past runs, with its provider, most recent first. Never rejects. */
  usedModels: () =>
    readOr<UsedModel[]>(
      () => window.mosaic.modelProviders.usedModels(),
      [],
      'Could not read the models used before'
    ),
  /** The provider's models that were used in past runs, most recent first. Never rejects. */
  usedBefore: async (provider: ModelProviderId) => {
    const used = await modelsService.usedModels();
    return used.filter((each) => each.provider === provider).map((each) => each.model);
  },
};
