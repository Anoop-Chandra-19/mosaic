import { normalizeOllamaAddress } from '@shared/model-providers/serverAddress';
import type { OllamaModel, OllamaModels } from '@shared/types/modelProviders';
import { SERVER_MODELS_TIMEOUT_MS } from '../providerEndpoints';

/** The part of `fetch` that these requests use. Main passes Electron's `net.fetch`. */
export type OllamaFetch = (
  url: string,
  init: { method?: 'POST'; body?: string; signal: AbortSignal }
) => Promise<Response>;

type PulledModel = Pick<OllamaModel, 'name' | 'sizeBytes' | 'parameterSize'>;

interface ModelDetails {
  canChat: boolean;
  canUseTools: boolean | null;
  maxContextTokens: number | null;
}

function parseTags(body: unknown): PulledModel[] {
  const listed = (body as { models?: unknown } | null)?.models;
  if (!Array.isArray(listed)) throw new Error('No model list in the answer');
  return listed.flatMap((entry: unknown) => {
    const model = entry as {
      name?: unknown;
      size?: unknown;
      details?: { parameter_size?: unknown };
    } | null;
    if (typeof model?.name !== 'string' || model.name === '') return [];
    return [
      {
        name: model.name,
        sizeBytes: typeof model.size === 'number' ? model.size : 0,
        parameterSize:
          typeof model.details?.parameter_size === 'string' ? model.details.parameter_size : null,
      },
    ];
  });
}

function readPositiveNumber(value: unknown): number | null {
  return typeof value === 'number' && value > 0 ? value : null;
}

/**
 * Reads one model's details from `/api/show`. Ollama's model list includes embedding models,
 * and only this request says which models can chat. If the request fails, or Ollama is too old
 * to report capabilities, the model is treated as a chat model so it still appears.
 */
async function readModelDetails(
  fetch: OllamaFetch,
  address: string,
  name: string
): Promise<ModelDetails> {
  try {
    const response = await fetch(`${address}/api/show`, {
      method: 'POST',
      body: JSON.stringify({ model: name }),
      signal: AbortSignal.timeout(SERVER_MODELS_TIMEOUT_MS),
    });
    const { capabilities, model_info: modelInfo = {} } = (await response.json()) as {
      capabilities?: unknown;
      model_info?: Record<string, unknown>;
    };
    // The field's name starts with the model's architecture, such as `qwen35.context_length`.
    const contextKey = Object.keys(modelInfo).find((key) => key.endsWith('.context_length'));
    const reported = Array.isArray(capabilities) ? capabilities : null;
    return {
      canChat: reported?.includes('completion') ?? true,
      canUseTools: reported?.includes('tools') ?? null,
      maxContextTokens: contextKey ? readPositiveNumber(modelInfo[contextKey]) : null,
    };
  } catch {
    return { canChat: true, canUseTools: null, maxContextTokens: null };
  }
}

/**
 * Reads the context length, in tokens, of each model Ollama has loaded, from `/api/ps`.
 * Returns an empty map if the request fails.
 */
async function readLoadedContextTokens(
  fetch: OllamaFetch,
  address: string
): Promise<Map<string, number>> {
  const loaded = new Map<string, number>();
  try {
    const response = await fetch(`${address}/api/ps`, {
      signal: AbortSignal.timeout(SERVER_MODELS_TIMEOUT_MS),
    });
    const { models } = (await response.json()) as {
      models?: { name?: unknown; context_length?: unknown }[];
    };
    for (const model of models ?? []) {
      const tokens = readPositiveNumber(model.context_length);
      if (typeof model.name === 'string' && tokens !== null) loaded.set(model.name, tokens);
    }
  } catch {
    // Older versions of Ollama don't report this. The model list works without it.
  }
  return loaded;
}

/**
 * Returns the chat models downloaded to an Ollama server, sorted by name. The address comes from
 * the renderer, so main checks that it is a valid http(s) address before sending a request.
 * If a request fails, this returns the reason and does not throw.
 */
export async function listOllamaModels(
  fetch: OllamaFetch,
  requestedAddress: unknown
): Promise<OllamaModels> {
  const address =
    typeof requestedAddress === 'string' ? normalizeOllamaAddress(requestedAddress) : null;
  if (address === null) return { ok: false, reason: 'invalid-address' };

  let response: Response;
  try {
    response = await fetch(`${address}/api/tags`, {
      signal: AbortSignal.timeout(SERVER_MODELS_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, reason: 'unreachable' };
  }

  let pulled: PulledModel[];
  try {
    if (!response.ok) throw new Error(`Ollama answered ${response.status}`);
    pulled = parseTags(await response.json());
  } catch {
    return { ok: false, reason: 'failed' };
  }

  const [details, loaded] = await Promise.all([
    Promise.all(pulled.map((model) => readModelDetails(fetch, address, model.name))),
    readLoadedContextTokens(fetch, address),
  ]);
  const models = pulled
    .map((model, index) => ({
      ...model,
      maxContextTokens: details[index].maxContextTokens,
      loadedContextTokens: loaded.get(model.name) ?? null,
      canUseTools: details[index].canUseTools,
    }))
    .filter((_, index) => details[index].canChat)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, models };
}
