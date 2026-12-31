import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modelsService } from '@/lib/services/modelsService';
import { secretsService } from '@/lib/services/secretsService';
import type { OllamaModels, OpenAiCompatibleModels } from '@shared/types/modelProviders';
import type { ListedModels, ModelListing } from '@shared/types/secrets';
import { useAgentSettingsStore } from '../agentSettingsStore';
import {
  askForKeyedModelList,
  askForModelList,
  loadSavedModelList,
  recheckServerAfterRun,
  useModelListStore,
} from '../modelListStore';

// The settings store saves through the window, which these tests don't have.
vi.mock('@/lib/services/settingsStorage', () => ({
  settingsStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}));

const HOME = 'http://localhost:8080';
const OFFICE = 'http://192.168.1.50:8080';

const listing = (...models: string[]): OpenAiCompatibleModels => ({ ok: true, models });
const UNREACHABLE: OpenAiCompatibleModels = { ok: false, reason: 'unreachable' };

/** One function per request made. Calling it finishes that request with the given result. */
let answers: ((models: OpenAiCompatibleModels) => void)[];

const askFor = (source: string, isRefresh = false) =>
  askForModelList(
    {
      provider: 'openaiCompatible',
      source,
      ask: () => new Promise<OpenAiCompatibleModels>((resolve) => answers.push(resolve)),
    },
    isRefresh
  );

const readAnswer = () => useModelListStore.getState().openaiCompatible?.answer;
const isWaiting = () => useModelListStore.getState().openaiCompatible?.waitingFor !== null;

beforeEach(() => {
  answers = [];
  useModelListStore.setState({}, true);
});

describe('modelListStore', () => {
  it('makes one request when two screens need the same list', async () => {
    const first = askFor(HOME);
    await askFor(HOME);
    expect(answers).toHaveLength(1);

    answers[0](listing('qwen'));
    await first;
    expect(readAnswer()).toEqual(listing('qwen'));
    expect(isWaiting()).toBe(false);
  });

  it('keeps the cached list available while a new request is running', async () => {
    const first = askFor(HOME);
    answers[0](listing('qwen'));
    await first;

    const second = askFor(HOME);
    expect(readAnswer()).toEqual(listing('qwen'));
    expect(isWaiting()).toBe(true);
    answers[1](listing('qwen', 'gemma'));
    await second;
    expect(readAnswer()).toEqual(listing('qwen', 'gemma'));
  });

  it('ignores the old address’s result after the address changes', async () => {
    const home = askFor(HOME);
    const office = askFor(OFFICE);
    expect(readAnswer()).toBeNull();

    answers[1](listing('llama'));
    await office;
    answers[0](listing('qwen'));
    await home;
    expect(readAnswer()).toEqual(listing('llama'));
  });

  it('ignores an older request that finishes after a refresh', async () => {
    const first = askFor(HOME);
    const retry = askFor(HOME, true);
    expect(answers).toHaveLength(2);

    answers[1](listing('qwen'));
    await retry;
    answers[0](UNREACHABLE);
    await first;
    expect(readAnswer()).toEqual(listing('qwen'));
  });
});

describe('askForKeyedModelList', () => {
  const keyedListing = (model: string, isOutdated: boolean): ListedModels => ({
    ok: true,
    list: { models: [model], withoutTools: [], hiddenCount: 0, listedAt: 1_000 },
    isOutdated,
  });

  /** Makes main return these results in order, and records whether each call was a refresh. */
  function answerFromMain(...results: ModelListing[]) {
    return vi
      .spyOn(secretsService, 'listModels')
      .mockImplementation(
        async () => results.shift() ?? { ok: false, reason: 'failed', savedList: null }
      );
  }

  afterEach(() => vi.restoreAllMocks());

  it('requests a new list from the provider when the saved one is outdated', async () => {
    const listModels = answerFromMain(keyedListing('gpt-5', true), keyedListing('gpt-6', false));
    const shown: (ModelListing | null | undefined)[] = [];
    const unsubscribe = useModelListStore.subscribe((s) => shown.push(s.openai?.answer));

    await askForKeyedModelList('openai', '1000');
    unsubscribe();

    expect(listModels.mock.calls).toEqual([
      ['openai', false],
      ['openai', true],
    ]);
    // The outdated list is shown until the new one replaces it.
    expect(shown).toEqual([
      null,
      keyedListing('gpt-5', true),
      keyedListing('gpt-5', true),
      keyedListing('gpt-6', false),
    ]);
  });

  it('makes one call when the saved list is recent', async () => {
    const listModels = answerFromMain(keyedListing('gpt-6', false));
    await askForKeyedModelList('openai', '1000');
    expect(listModels).toHaveBeenCalledTimes(1);
  });

  it('requests a new list after an outdated one was cached from the database', async () => {
    vi.spyOn(secretsService, 'readSavedModels').mockResolvedValue(keyedListing('gpt-5', true));
    const listModels = answerFromMain(keyedListing('gpt-5', true), keyedListing('gpt-6', false));

    await loadSavedModelList('openai', '1000');
    expect(useModelListStore.getState().openai?.answer).toEqual(keyedListing('gpt-5', true));
    expect(listModels).not.toHaveBeenCalled();

    await askForKeyedModelList('openai', '1000');
    expect(useModelListStore.getState().openai?.answer).toEqual(keyedListing('gpt-6', false));
  });

  it('does not replace a requested list with the one from the database', async () => {
    answerFromMain(keyedListing('gpt-6', false));
    let finishRead = (_listing: ListedModels) => {};
    vi.spyOn(secretsService, 'readSavedModels').mockReturnValue(
      new Promise((resolve) => (finishRead = resolve))
    );
    const reading = loadSavedModelList('openai', '1000');
    await askForKeyedModelList('openai', '1000');
    finishRead(keyedListing('gpt-5', true));
    await reading;
    expect(useModelListStore.getState().openai?.answer).toEqual(keyedListing('gpt-6', false));
  });
});

describe('recheckServerAfterRun', () => {
  const askOllama = (answer: OllamaModels) =>
    vi.spyOn(modelsService, 'ollamaModels').mockResolvedValue(answer);

  beforeEach(() =>
    useAgentSettingsStore.setState({ provider: 'ollama', ollamaAddress: 'http://localhost:11434' })
  );
  afterEach(() => vi.restoreAllMocks());

  it('asks the server again only when the run and the last result disagree', async () => {
    const ask = askOllama({ ok: true, models: [] });
    await recheckServerAfterRun(true);
    expect(ask).not.toHaveBeenCalled();

    ask.mockResolvedValue({ ok: false, reason: 'unreachable' });
    await recheckServerAfterRun(false);
    expect(useModelListStore.getState().ollama?.answer?.ok).toBe(false);

    ask.mockResolvedValue({ ok: true, models: [] });
    await recheckServerAfterRun(true);
    expect(useModelListStore.getState().ollama?.answer?.ok).toBe(true);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('contacts nothing after a run with a provider that needs a key', async () => {
    useAgentSettingsStore.setState({ provider: 'openai' });
    const listModels = vi.spyOn(secretsService, 'listModels');
    await recheckServerAfterRun(false);
    expect(listModels).not.toHaveBeenCalled();
  });
});
