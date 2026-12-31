import { describe, expect, it } from 'vitest';
import type { ModelList, ModelListing } from '@shared/types/secrets';
import { findModelProblem } from '../findModelProblem';
import { readKeyedList, readOllamaList, readServerList, type MenuProvider } from '../menuProvider';
import { describeFailure, describeProviderStatus, describeKeyFix } from '../menuWords';
import { formatModelLabel, formatProviderName } from '../modelLabel';

const LIST: ModelList = {
  models: ['gpt-6'],
  withoutTools: ['gpt-story'],
  hiddenCount: 1,
  listedAt: 1_000,
};
const READY = { status: 'ready', models: ['gpt-6'], withoutTools: ['gpt-story'] };

const failed = (
  reason: Extract<ModelListing, { ok: false }>['reason'],
  savedList: ModelList | null = null
): ModelListing => ({ ok: false, reason, savedList });

describe('reading a provider’s list', () => {
  it('uses the last saved list when a refresh fails, unless the key was refused', () => {
    expect(readKeyedList('saved', failed('unreachable', LIST), false)).toEqual(READY);
    expect(readKeyedList('saved', failed('refused', LIST), false)).toEqual({
      status: 'keyRefused',
    });
  });

  it('says a list is loading while a failed one is requested again', () => {
    expect(readKeyedList('saved', failed('unreachable'), false).status).toBe('failed');
    expect(readKeyedList('saved', failed('unreachable'), true).status).toBe('loading');
    expect(readServerList({ ok: false, reason: 'unreachable' }, true).status).toBe('loading');
  });

  it('expects no list for a missing or unchecked key', () => {
    expect(readKeyedList('none', null, false).status).toBe('notAsked');
    expect(readKeyedList('unchecked', null, false).status).toBe('notAsked');
    expect(readKeyedList('refused', null, false).status).toBe('keyRefused');
  });

  it('separates Ollama’s models that can’t use tools, and allows ones it doesn’t describe', () => {
    const model = (name: string, canUseTools: boolean | null) => ({
      name,
      canUseTools,
      sizeBytes: 0,
      parameterSize: null,
      maxContextTokens: null,
      loadedContextTokens: null,
    });
    const models = [model('qwen', true), model('old', null), model('story', false)];
    expect(readOllamaList({ ok: true, models }, false)).toEqual({
      status: 'ready',
      models: ['qwen', 'old'],
      withoutTools: ['story'],
    });
  });
});

const SERVER: MenuProvider = {
  id: 'openaiCompatible',
  keyState: 'local',
  address: 'http://192.168.1.50:8080',
  list: { status: 'failed', failure: { reason: 'unreachable' } },
  used: [],
};
const OPENAI: MenuProvider = {
  id: 'openai',
  keyState: 'saved',
  address: null,
  list: { status: 'ready', models: ['gpt-6'], withoutTools: ['gpt-story'] },
  used: [],
};

describe('findModelProblem', () => {
  it('returns a problem only when the key or the model list shows one', () => {
    expect(findModelProblem(OPENAI, 'gpt-6')).toBeNull();
    // A name that isn't listed may still work.
    expect(findModelProblem(OPENAI, 'gpt-7')).toBeNull();
    expect(findModelProblem(OPENAI, 'gpt-story')).toBe('cantUseTools');
    expect(findModelProblem({ ...OPENAI, keyState: 'none' }, 'gpt-6')).toBe('noKey');
    expect(findModelProblem({ ...OPENAI, list: { status: 'keyRefused' } }, 'gpt-6')).toBe(
      'keyRefused'
    );
    expect(findModelProblem(SERVER, 'qwen')).toBe('notAnswering');
    // A provider on the internet can still run a model when only its list can't be reached.
    expect(findModelProblem({ ...OPENAI, list: SERVER.list }, 'gpt-6')).toBeNull();
  });
});

describe('menu words', () => {
  const say = (provider: MenuProvider, hasRetried = false) => {
    if (provider.list.status !== 'failed') throw new Error('Expected a failed list');
    const words = describeFailure(provider, provider.list.failure, {
      hasRetried,
      hasModelsAbove: true,
    });
    return [words.before, words.address, words.after].join('');
  };

  it('asks about the computer the server runs on', () => {
    expect(say(SERVER)).toBe('Nothing answers at 192.168.1.50:8080. Is that computer on?');
    expect(say(SERVER, true)).toBe('Still nothing at 192.168.1.50:8080. Is that computer on?');
    expect(say({ ...SERVER, id: 'ollama', address: 'http://127.0.0.1:11434' })).toBe(
      'Nothing answers at 127.0.0.1:11434. Is Ollama running?'
    );
    expect(say({ ...OPENAI, list: SERVER.list })).toBe(
      'Couldn’t reach OpenAI to load more models.'
    );
  });

  it('says where a server runs, and marks only keys that need the user', () => {
    const answering = { ...SERVER, list: OPENAI.list };
    expect(describeProviderStatus(answering)?.text).toBe('On another computer');
    expect(describeProviderStatus({ ...answering, address: 'http://localhost:8080' })?.text).toBe(
      'On your computer'
    );
    expect(describeProviderStatus(OPENAI)).toBeNull();
    const unchecked: MenuProvider = {
      ...OPENAI,
      keyState: 'unchecked',
      list: { status: 'notAsked' },
    };
    expect(describeProviderStatus(unchecked)).toEqual({ text: 'Key not checked', isWarning: true });
    expect(describeKeyFix(unchecked)).toBe('Check the key in Settings…');
    expect(describeKeyFix(OPENAI)).toBeNull();
  });
});

describe('names in the prompt box', () => {
  it.each([
    ['openai/gpt-5.6-terra', 'gpt-5.6-terra'],
    ['claude-sonnet-5', 'claude sonnet-5'],
    ['claude-haiku-4-5-20251001', 'claude haiku-4-5'],
    ['gpt-5-2025-08-07', 'gpt-5'],
    ['/models/Qwen3-14B-Q4_K_M.gguf', 'Qwen3-14B-Q4_K_M'],
    ['qwen3.5:9b', 'qwen3.5:9b'],
    ['models/gemini-3-pro', 'gemini-3-pro'],
  ])('shortens %s to %s', (model, label) => expect(formatModelLabel(model)).toBe(label));

  it('never names an OpenAI-compatible server as OpenAI', () => {
    expect(formatProviderName('openaiCompatible')).toBe('Your server');
    expect(formatProviderName('openai')).toBe('OpenAI');
  });
});
