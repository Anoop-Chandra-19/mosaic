import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { secretsService } from '@/lib/services/secretsService';
import type { OpenAiCompatibleModels } from '@shared/types/modelProviders';
import type { ModelListing } from '@shared/types/secrets';
import { askForKeyedModelList, askForModelList, useModelListStore } from '../modelListStore';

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
  const keyedListing = (model: string, isOutdated: boolean): ModelListing => ({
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
});
