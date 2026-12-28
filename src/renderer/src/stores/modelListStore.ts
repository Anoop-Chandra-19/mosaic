import { useEffect, useEffectEvent } from 'react';
import { create } from 'zustand';
import { modelsService } from '@/lib/services/modelsService';
import { secretsService } from '@/lib/services/secretsService';
import type {
  ModelProviderId,
  OllamaModels,
  OpenAiCompatibleModels,
} from '@shared/types/modelProviders';
import type { KeyedProvider, ModelListing, SavedKey } from '@shared/types/secrets';

/*
 * This store caches each provider's model list in memory, so every screen shows the same
 * list. The cache is empty when Mosaic starts and is never written to the database.
 *
 * A screen reads a list with one of the hooks below. The hook requests the list from main
 * when the screen opens. While a request is running, the screen shows the cached list.
 * The hooks request nothing while `isActive` is false, which is how screens avoid
 * contacting a provider when AI is off.
 */

/** The type of result each provider's request returns: a list, or the reason it failed. */
type ModelListAnswers = Record<KeyedProvider, ModelListing> & {
  ollama: OllamaModels;
  openaiCompatible: OpenAiCompatibleModels;
};

interface AskedList<T> {
  /**
   * This identifies the key or server the list came from: the time the key was saved, or the
   * server's address. When it changes, the cached list is no longer shown.
   */
  source: string;
  /** The result of the last finished request, or null if none has finished. */
  answer: T | null;
  /** The ID of the newest request while it is running, or null when no request is running. */
  waitingFor: number | null;
}

type ModelListState = { [P in ModelProviderId]?: AskedList<ModelListAnswers[P]> };

export const useModelListStore = create<ModelListState>()(() => ({}));

let lastRequest = 0;

interface ListRequest<P extends ModelProviderId> {
  provider: P;
  source: string;
  /** Requests the list from main. If that fails, it returns the reason and does not throw. */
  ask: () => Promise<ModelListAnswers[P]>;
}

const setAskedList = <P extends ModelProviderId>(
  provider: P,
  asked: AskedList<ModelListAnswers[P]>
) => useModelListStore.setState({ [provider]: asked } as ModelListState);

/**
 * Requests a provider's list and caches the result. It does nothing if a request for the same
 * list is already running, unless `isRefresh` is true. If several requests overlap, only the
 * newest one's result is cached.
 */
export async function askForModelList<P extends ModelProviderId>(
  { provider, source, ask }: ListRequest<P>,
  isRefresh = false
): Promise<void> {
  const readAsked = (): AskedList<ModelListAnswers[P]> | undefined =>
    useModelListStore.getState()[provider];
  const before = readAsked();
  const isSameSource = before?.source === source;
  if (isSameSource && before.waitingFor !== null && !isRefresh) return;

  const request = ++lastRequest;
  const lastAnswer = isSameSource ? before.answer : null;
  setAskedList(provider, { source, answer: lastAnswer, waitingFor: request });
  const answer = await ask();
  if (readAsked()?.waitingFor === request) {
    setAskedList(provider, { source, answer, waitingFor: null });
  }
}

export interface ModelListView<T> {
  /** The cached result, or null if there is none yet. */
  answer: T | null;
  /** True while a request is running. `answer` may still have the previous result. */
  isWaiting: boolean;
  refresh: () => void;
}

function useAskedList<P extends ModelProviderId>(
  isActive: boolean,
  provider: P,
  source: string,
  ask: (isRefresh: boolean) => Promise<ModelListAnswers[P]>
): ModelListView<ModelListAnswers[P]> {
  const asked: AskedList<ModelListAnswers[P]> | undefined = useModelListStore((s) => s[provider]);
  const request = (isRefresh: boolean) =>
    void askForModelList({ provider, source, ask: () => ask(isRefresh) }, isRefresh);
  const askNow = useEffectEvent(() => request(false));

  useEffect(() => {
    if (isActive) askNow();
  }, [isActive, provider, source]);

  const current = asked?.source === source ? asked : null;
  return {
    answer: current?.answer ?? null,
    isWaiting: isActive && (current === null || current.waitingFor !== null),
    refresh: () => request(true),
  };
}

/**
 * Returns the chat models a saved key can use. Main has its own cache of these lists, so it
 * contacts the provider only when that cache has no list for this key, or on `refresh`.
 * Nothing is requested for a key that has not passed a check.
 */
export function useKeyedModelList(
  isActive: boolean,
  provider: KeyedProvider,
  saved: SavedKey | undefined
): ModelListView<ModelListing> {
  const isAsking = isActive && saved !== undefined && saved.checkedAt !== null;
  const list = useAskedList(isAsking, provider, String(saved?.savedAt), (isRefresh) =>
    secretsService.listModels(provider, isRefresh)
  );
  return isAsking ? list : { ...list, answer: null };
}

/** Returns the chat models downloaded to the Ollama server at `address`. */
export function useOllamaModelList(isActive: boolean, address: string) {
  return useAskedList(isActive, 'ollama', address, () => modelsService.ollamaModels(address));
}

/** Returns the models listed by the OpenAI-compatible server at `address`. */
export function useOpenAiCompatibleModelList(isActive: boolean, address: string) {
  return useAskedList(isActive, 'openaiCompatible', address, () =>
    modelsService.openAiCompatibleModels(address)
  );
}
