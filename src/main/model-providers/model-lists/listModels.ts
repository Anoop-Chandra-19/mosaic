import type { KeyedProvider, ModelList } from '@shared/types/secrets';
import { MODEL_LIST_TIMEOUT_MS, PROVIDER_API_URL } from '../providerEndpoints';

/** The part of `fetch` that key checks and model lists use. Main passes Electron's `net.fetch`. */
export type ModelListFetch = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal }
) => Promise<Response>;

/** The models a provider returned for a key. The caller adds the time of the request. */
export type ProviderModels = Omit<ModelList, 'listedAt'>;

export type ModelListAnswer =
  | ({ ok: true } & ProviderModels)
  | { ok: false; reason: 'refused' | 'unreachable' | 'failed'; httpStatus?: number };

type Failure = Extract<ModelListAnswer, { ok: false }>;

/** No provider has this many pages. The limit stops the loop if a provider never sends a last page. */
const MAX_PAGES = 20;

/**
 * `chat`: the assistant can use this model. `chatWithoutTools`: the model writes text, but the
 * provider says it can't call tools, and the assistant needs tools. `other`: the model is for
 * something else, such as embeddings, speech or images.
 */
type ModelKind = 'chat' | 'chatWithoutTools' | 'other';

/** One model from a provider's list, of any kind. */
interface ListedModel {
  id: string;
  /**
   * When the model was created, or 0 if the provider doesn't say. Some providers use seconds
   * and others milliseconds, so this is only for sorting one provider's models.
   */
  created: number;
  kind: ModelKind;
}

interface ListPage {
  models: ListedModel[];
  /** The next page's URL, if there is one. */
  next: string | null;
}

interface ModelListSource {
  firstUrl: string;
  headers(key: string): Record<string, string>;
  readPage(body: unknown, url: string): ListPage;
}

type Entry = Record<string, unknown>;

function readEntries(list: unknown): Entry[] {
  if (!Array.isArray(list)) throw new Error('No model list in the answer');
  return list.filter(
    (entry: unknown): entry is Entry => typeof entry === 'object' && entry !== null
  );
}

const readText = (value: unknown) => (typeof value === 'string' ? value : '');
const readNumber = (value: unknown) => (typeof value === 'number' ? value : 0);
const readDate = (value: unknown) => (typeof value === 'string' ? Date.parse(value) || 0 : 0);

/**
 * OpenAI's list includes models that can't chat and doesn't say what each model is for, so
 * this finds them by name.
 */
const NOT_CHAT_OPENAI =
  /embedding|whisper|tts|dall-e|image|moderation|davinci|babbage|realtime|audio|transcribe|sora/;

/**
 * Google says which models support `generateContent`, but some image and speech models do too,
 * so this finds those by name.
 */
const NOT_CHAT_GEMINI = /embedding|image|tts|aqa/;

/**
 * OpenRouter says whether each model can call tools and what it produces. A model without tools
 * counts as a chat model only if text is all it produces.
 */
function readOpenRouterKind(entry: Entry): ModelKind {
  const { supported_parameters: parameters, architecture } = entry;
  if (Array.isArray(parameters) && parameters.includes('tools')) return 'chat';
  const outputs = (architecture as Entry | null | undefined)?.output_modalities;
  const isTextOnly = !Array.isArray(outputs) || outputs.every((output) => output === 'text');
  return isTextOnly ? 'chatWithoutTools' : 'other';
}

function withQuery(url: string, name: string, value: string): string {
  const next = new URL(url);
  next.searchParams.set(name, value);
  return next.toString();
}

const SOURCES: Record<KeyedProvider, ModelListSource> = {
  openai: {
    firstUrl: `${PROVIDER_API_URL.openai}/models`,
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
    readPage: (body) => ({
      models: readEntries((body as Entry).data).map((entry) => ({
        id: readText(entry.id),
        created: readNumber(entry.created),
        kind: NOT_CHAT_OPENAI.test(readText(entry.id)) ? 'other' : 'chat',
      })),
      next: null,
    }),
  },
  anthropic: {
    firstUrl: `${PROVIDER_API_URL.anthropic}/v1/models?limit=1000`,
    headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
    readPage: (body, url) => {
      const page = body as Entry;
      return {
        models: readEntries(page.data).map((entry) => ({
          id: readText(entry.id),
          created: readDate(entry.created_at),
          kind: 'chat',
        })),
        next:
          page.has_more === true && typeof page.last_id === 'string'
            ? withQuery(url, 'after_id', page.last_id)
            : null,
      };
    },
  },
  google: {
    firstUrl: `${PROVIDER_API_URL.google}/v1beta/models?pageSize=1000`,
    headers: (key) => ({ 'x-goog-api-key': key }),
    readPage: (body, url) => {
      const page = body as Entry;
      return {
        models: readEntries(page.models).map((entry) => {
          const id = readText(entry.name).replace(/^models\//, '');
          const methods = Array.isArray(entry.supportedGenerationMethods)
            ? entry.supportedGenerationMethods
            : [];
          const isChat = methods.includes('generateContent') && !NOT_CHAT_GEMINI.test(id);
          return { id, created: 0, kind: isChat ? 'chat' : 'other' };
        }),
        next:
          typeof page.nextPageToken === 'string' && page.nextPageToken !== ''
            ? withQuery(url, 'pageToken', page.nextPageToken)
            : null,
      };
    },
  },
  openrouter: {
    firstUrl: `${PROVIDER_API_URL.openrouter}/models`,
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
    readPage: (body) => ({
      models: readEntries((body as Entry).data).map((entry) => ({
        id: readText(entry.id),
        created: readNumber(entry.created),
        kind: readOpenRouterKind(entry),
      })),
      next: null,
    }),
  },
};

/** Returns why the provider's response failed, or null if it succeeded. */
export async function readFailure(response: Response): Promise<Failure | null> {
  const httpStatus = response.status;
  if (response.ok) return null;
  if (httpStatus === 401 || httpStatus === 403) return { ok: false, reason: 'refused', httpStatus };
  // Google responds to an invalid key with status 400 instead of 401.
  if (httpStatus === 400 && (await response.text().catch(() => '')).includes('API_KEY_INVALID')) {
    return { ok: false, reason: 'refused', httpStatus };
  }
  return { ok: false, reason: 'failed', httpStatus };
}

/** Sends one request. If there is no response, it returns `unreachable` and does not throw. */
export async function requestWithKey(
  url: string,
  headers: Record<string, string>,
  fetch: ModelListFetch
): Promise<Response | Failure> {
  try {
    return await fetch(url, { headers, signal: AbortSignal.timeout(MODEL_LIST_TIMEOUT_MS) });
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
}

/**
 * Returns the names of the models of one kind, newest first. If the provider gives no dates,
 * the models stay in the provider's order.
 */
function pickNewestFirst(listed: ListedModel[], kind: ModelKind): string[] {
  return listed
    .filter((model) => model.kind === kind && model.id !== '')
    .sort((a, b) => b.created - a.created)
    .map((model) => model.id);
}

/**
 * Requests every page of the provider's model list and returns the chat models. This costs no
 * tokens. The key is sent in a header and never in the URL, because URLs can end up in logs.
 * If a request fails, this returns the reason and does not throw.
 */
export async function listModels(
  provider: KeyedProvider,
  key: string,
  fetch: ModelListFetch
): Promise<ModelListAnswer> {
  const source = SOURCES[provider];
  const headers = source.headers(key);
  const listed: ListedModel[] = [];
  let url: string | null = source.firstUrl;
  for (let page = 0; url !== null && page < MAX_PAGES; page++) {
    const response = await requestWithKey(url, headers, fetch);
    if (!(response instanceof Response)) return response;
    const failure = await readFailure(response);
    if (failure) return failure;
    try {
      const read = source.readPage(await response.json(), url);
      listed.push(...read.models);
      url = read.next;
    } catch {
      return { ok: false, reason: 'failed', httpStatus: response.status };
    }
  }
  const chat = pickNewestFirst(listed, 'chat');
  return {
    ok: true,
    models: [...new Set(chat)],
    withoutTools: [...new Set(pickNewestFirst(listed, 'chatWithoutTools'))],
    hiddenCount: listed.length - chat.length,
  };
}
